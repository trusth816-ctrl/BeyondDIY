-- =============================================================================
-- Beyond DIY - database update for Part 8.1
--   * Video triage: a video call with the tradesperson before any quote
--   * "Fixed on the video call": a fixed fee the owner agrees to first
--   * After "We couldn't agree": find another tradesperson / ask the landlord again
-- Run AFTER schema-part-8.sql. Does not delete any data. Safe to run more than once.
-- =============================================================================

-- New values for two lists. (These two lines must come before the rest.)
alter type public.quote_kind add value if not exists 'video_fix';
alter type public.job_status add value if not exists 'video_fix_pending';

begin;

-- -----------------------------------------------------------------------------
-- 1. Settings
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, int_value, description) values
  ('video_triage_required', 1, '1 = a video call must happen before a service fee quote. 0 = off (only for tests).'),
  ('video_fix_fee_pence', 2500, 'Fixed fee when a problem is fixed on the video call (2500 = £25.00). Commission is added on top.')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2. New columns
-- -----------------------------------------------------------------------------
alter table public.jobs add column if not exists triage_outcome text
  check (triage_outcome is null or triage_outcome in ('visit_needed', 'fixed_on_call', 'not_my_trade', 'emergency'));
alter table public.jobs add column if not exists triaged_at timestamptz;
alter table public.jobs add column if not exists triage_note text check (triage_note is null or length(triage_note) <= 500);
alter table public.jobs add column if not exists video_room_name text check (video_room_name is null or video_room_name ~ '^[A-Za-z0-9_-]{1,80}$');
alter table public.jobs add column if not exists video_room_expires_at timestamptz;

alter table public.issues add column if not exists follow_up_of uuid references public.issues (id) on delete set null;
alter table public.issues add column if not exists video_fix_fee_pence integer check (video_fix_fee_pence is null or video_fix_fee_pence between 0 and 100000);
alter table public.issues add column if not exists video_fix_agreed_by uuid references public.profiles (id) on delete set null;
alter table public.issues add column if not exists video_fix_agreed_at timestamptz;

-- Only one open follow-up per report.
create unique index if not exists issues_one_open_follow_up on public.issues (follow_up_of)
  where follow_up_of is not null and status in ('awaiting_approval', 'approved');

-- -----------------------------------------------------------------------------
-- 3. No service fee quote until the video call has been done (outcome recorded).
-- -----------------------------------------------------------------------------
create or replace function private.check_triage_before_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind::text = 'service_fee' and coalesce(private.setting('video_triage_required'), 1) = 1
     and not exists (select 1 from public.jobs j where j.id = new.job_id and j.triage_outcome in ('visit_needed', 'emergency')) then
    raise exception 'Do the video call first, then record that a visit is needed' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists check_triage_before_quote on public.quotes;
create trigger check_triage_before_quote before insert on public.quotes
  for each row execute function private.check_triage_before_quote();

-- -----------------------------------------------------------------------------
-- 4. Video call access. The tradesperson on the job, the person who reported it,
--    and the landlord side can join, while the job is open.
-- -----------------------------------------------------------------------------
create or replace function public.video_call_access(p_job_id uuid)
returns table (room_name text, room_expires_at timestamptz, display_name text, is_tradesperson boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_job public.jobs%rowtype; v_issue public.issues%rowtype; v_trade boolean;
begin
  select * into v_job from public.jobs where id = p_job_id;
  select * into v_issue from public.issues where id = v_job.issue_id;
  v_trade := coalesce(private.is_on_job(p_job_id), false);
  if v_job.id is null or not (v_trade or coalesce(v_issue.reported_by = (select auth.uid()), false)
                              or coalesce(private.can_manage_property(v_issue.property_id), false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status::text not in ('accepted', 'service_fee_quoted', 'service_fee_held', 'parts_quoted', 'parts_accepted', 'video_fix_pending') then
    raise exception 'Video calls are only available while the job is open' using errcode = '23514';
  end if;
  return query select v_job.video_room_name, v_job.video_room_expires_at,
                      coalesce(private.short_name((select auth.uid())), 'Guest'), v_trade;
end $$;

-- Only the server (the video-room Edge Function, using the service role) records the room.
create or replace function public.set_video_room(p_job_id uuid, p_room_name text, p_expires_at timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.jobs set video_room_name = p_room_name, video_room_expires_at = p_expires_at, updated_at = now()
  where id = p_job_id;
end $$;

-- -----------------------------------------------------------------------------
-- 5. The owner agrees the video-fix fee (before the call). Owners only: managers
--    can't approve prices.
-- -----------------------------------------------------------------------------
create or replace function public.agree_video_fix(p_issue_id uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_issue public.issues%rowtype; v_fee integer := coalesce(private.setting('video_fix_fee_pence'), 2500);
begin
  select * into v_issue from public.issues where id = p_issue_id for update;
  if not found or not coalesce(private.owns_property(v_issue.property_id), false) then
    raise exception 'Only the property owner can agree prices' using errcode = '42501';
  end if;
  if v_issue.status not in ('awaiting_approval', 'approved') then
    raise exception 'This report is closed' using errcode = '23514';
  end if;
  if exists (select 1 from public.jobs j where j.issue_id = p_issue_id and j.triage_outcome is not null) then
    raise exception 'The video call has already happened' using errcode = '23514';
  end if;
  if v_issue.video_fix_agreed_at is null then
    update public.issues set video_fix_fee_pence = v_fee, video_fix_agreed_by = (select auth.uid()), video_fix_agreed_at = now(), updated_at = now()
    where id = p_issue_id;
    return v_fee;
  end if;
  return v_issue.video_fix_fee_pence;
end $$;

-- -----------------------------------------------------------------------------
-- 6. The tradesperson records the outcome of the video call.
-- -----------------------------------------------------------------------------
create or replace function public.record_triage(p_job_id uuid, p_outcome text, p_note text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
  v_issue public.issues%rowtype;
  v_bps integer;
  v_quote uuid;
  v_commission integer;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not coalesce(private.is_on_job(p_job_id), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status::text <> 'accepted' or v_job.triage_outcome is not null then
    raise exception 'The video call outcome has already been recorded' using errcode = '23514';
  end if;
  if v_job.video_room_name is null then
    raise exception 'Start the video call first' using errcode = '23514';
  end if;
  if p_note is not null and length(p_note) > 500 then
    raise exception 'Keep the note under 500 characters' using errcode = '22023';
  end if;
  select * into v_issue from public.issues where id = v_job.issue_id for update;

  if p_outcome in ('visit_needed', 'emergency') then
    update public.jobs set triage_outcome = p_outcome, triaged_at = now(), triage_note = nullif(trim(p_note), ''), updated_at = now()
    where id = p_job_id;
    if p_outcome = 'emergency' then
      update public.issues set is_emergency = true, emergency_kind = coalesce(emergency_kind, 'reported_by_trade'), updated_at = now()
      where id = v_issue.id;
    end if;

  elsif p_outcome = 'not_my_trade' then
    -- Hand the job back: the next closest suitable tradesperson is asked (this one is skipped).
    update public.jobs
    set status = 'dispatching', assigned_business_id = null, assigned_worker_id = null, accepted_at = null,
        eta_minutes = null, on_way_at = null, arrived_at = null, video_room_name = null, video_room_expires_at = null,
        triage_outcome = null, triaged_at = null, triage_note = null, updated_at = now()
    where id = p_job_id;
    perform private.offer_next(p_job_id);

  elsif p_outcome = 'fixed_on_call' then
    if v_issue.video_fix_agreed_at is null then
      raise exception 'The owner hasn''t agreed the video-fix fee for this job, so choose "Visit needed"' using errcode = '23514';
    end if;
    v_bps := coalesce(v_job.commission_bps, private.commission_bps_for_property(v_issue.property_id));
    v_commission := private.pct_round(v_issue.video_fix_fee_pence, v_bps);
    -- The fee was agreed before the call, so the quote is recorded as accepted and held.
    insert into public.quotes (job_id, kind, status, subtotal_pence, commission_bps, commission_pence, total_pence,
                               submitted_by, decided_by, decided_at, note)
    values (p_job_id, 'video_fix'::public.quote_kind, 'accepted', v_issue.video_fix_fee_pence, v_bps, v_commission,
            v_issue.video_fix_fee_pence + v_commission, (select auth.uid()), v_issue.video_fix_agreed_by, v_issue.video_fix_agreed_at,
            nullif(trim(p_note), ''))
    returning id into v_quote;
    insert into public.payments (job_id, quote_id, status, amount_pence)
    values (p_job_id, v_quote, 'held', v_issue.video_fix_fee_pence + v_commission);
    update public.jobs
    set status = 'video_fix_pending'::public.job_status, triage_outcome = p_outcome, triaged_at = now(),
        triage_note = nullif(trim(p_note), ''), commission_bps = coalesce(commission_bps, v_bps), updated_at = now()
    where id = p_job_id;
  else
    raise exception 'Choose an outcome' using errcode = '22023';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 7. The person on the call (or the landlord side) confirms it's really fixed.
--    Fixed: the job closes and the fee is released. Not fixed: full refund and
--    the tradesperson sends a quote for a visit instead.
-- -----------------------------------------------------------------------------
create or replace function public.confirm_video_fix(p_job_id uuid, p_fixed boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_job public.jobs%rowtype; v_issue public.issues%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  select * into v_issue from public.issues where id = v_job.issue_id;
  if v_job.id is null or not (coalesce(v_issue.reported_by = (select auth.uid()), false)
                              or coalesce(private.can_manage_property(v_issue.property_id), false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status::text <> 'video_fix_pending' then
    raise exception 'There is nothing to confirm' using errcode = '23514';
  end if;
  if p_fixed then
    update public.jobs set status = 'closed', closed_at = now(), updated_at = now() where id = p_job_id;
    update public.payments pay
    set status = 'released', tradesperson_share_pence = q.subtotal_pence, platform_share_pence = q.commission_pence
    from public.quotes q
    where pay.quote_id = q.id and q.job_id = p_job_id and q.kind::text = 'video_fix' and pay.status = 'held';
  else
    update public.payments pay set status = 'refunded', refunded_pence = pay.amount_pence
    from public.quotes q
    where pay.quote_id = q.id and q.job_id = p_job_id and q.kind::text = 'video_fix' and pay.status = 'held';
    update public.quotes set status = 'withdrawn' where job_id = p_job_id and kind::text = 'video_fix' and status = 'accepted';
    update public.jobs set status = 'accepted', triage_outcome = 'visit_needed', updated_at = now() where id = p_job_id;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 8. After "We couldn't agree": ask again. The landlord side sends it straight
--    to dispatch; the tenant's request waits for the landlord's approval.
-- -----------------------------------------------------------------------------
create or replace function public.ask_again(p_issue_id uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v_issue public.issues%rowtype;
  v_landlord_side boolean;
  v_status public.issue_status;
  v_new uuid;
begin
  select * into v_issue from public.issues where id = p_issue_id;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_landlord_side := coalesce(private.can_manage_property(v_issue.property_id), false);
  if not (v_landlord_side
          or coalesce(v_issue.reported_by = me, false)
          or (v_issue.tenancy_id is not null and coalesce(private.is_tenant_of_tenancy(v_issue.tenancy_id), false))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs j where j.issue_id = p_issue_id and j.status = 'settled_by_dispute_rule') then
    raise exception 'You can ask again only after a job ended without the work being done' using errcode = '23514';
  end if;
  v_status := case when v_landlord_side then 'approved' else 'awaiting_approval' end;

  insert into public.issues (property_id, room_id, tenancy_id, reported_by, category_code, description,
                             is_emergency, emergency_kind, is_urgent, status, decided_at, decided_by, follow_up_of)
  values (v_issue.property_id, v_issue.room_id, v_issue.tenancy_id, me, v_issue.category_code, v_issue.description,
          false, null, v_issue.is_urgent, v_status, case when v_landlord_side then now() end,
          case when v_landlord_side then me end, p_issue_id)
  returning id into v_new;

  if v_landlord_side then
    perform private.create_job_for_issue(v_new);
  end if;
  return v_new;
exception when unique_violation then
  raise exception 'There is already an open request for this problem' using errcode = '23505';
end $$;

-- Dispatch skips anyone the customer already couldn't agree with on earlier
-- requests for the same problem (follows the chain of follow-ups).
create or replace function private.offer_next(p_job uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
  v_issue public.issues%rowtype;
  v_prop public.properties%rowtype;
  v_biz uuid;
  v_dist numeric;
  v_offer uuid;
begin
  select * into v_job from public.jobs where id = p_job for update;
  if v_job.status <> 'dispatching' then return null; end if;
  if exists (select 1 from public.dispatch_offers o where o.job_id = p_job and o.response is null) then
    return null;
  end if;
  select * into v_issue from public.issues where id = v_job.issue_id;
  select * into v_prop from public.properties where id = v_issue.property_id;

  select b.id,
         private.distance_km(coalesce(v_prop.latitude, 54.597), coalesce(v_prop.longitude, -5.930), b.base_latitude, b.base_longitude)
  into v_biz, v_dist
  from public.trade_businesses b
  where b.is_available and b.base_latitude is not null and b.base_longitude is not null
    and private.business_eligible_for(b.id, v_job.required_trade, v_issue.category_code)
    and not exists (select 1 from public.dispatch_offers o
                    where o.job_id = p_job and o.business_id = b.id and o.round = v_job.dispatch_round)
    and not exists (
      with recursive chain(id, depth) as (
        select v_issue.follow_up_of, 1
        union all
        select i2.follow_up_of, c.depth + 1 from public.issues i2 join chain c on i2.id = c.id
        where i2.follow_up_of is not null and c.depth < 20
      )
      select 1 from chain c join public.jobs j2 on j2.issue_id = c.id
      where j2.assigned_business_id = b.id and j2.status = 'settled_by_dispute_rule'
    )
  order by 2 asc, b.id
  limit 1;

  if v_biz is null then
    update public.jobs set status = 'no_tradesperson', updated_at = now() where id = p_job;
    return null;
  end if;

  insert into public.dispatch_offers (job_id, business_id, distance_km, expires_at, round)
  values (p_job, v_biz, v_dist, now() + make_interval(secs => private.setting('dispatch_offer_seconds')), v_job.dispatch_round)
  returning id into v_offer;
  return v_offer;
end $$;

-- Jobs fixed on the video call can be reviewed too (same rules otherwise).
create or replace function public.leave_review(p_job_id uuid, p_subject public.review_subject, p_rating integer, p_body text default null)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v_job public.jobs%rowtype;
  v_issue public.issues%rowtype;
  v_subject_profile uuid;
  v_subject_business uuid;
  v_review uuid;
begin
  select * into v_job from public.jobs where id = p_job_id;
  select * into v_issue from public.issues where id = v_job.issue_id;
  if v_job.id is null or v_job.status <> 'closed' or not exists (
       select 1 from public.payments pay join public.quotes q on q.id = pay.quote_id
       where q.job_id = p_job_id and q.kind::text in ('service_fee', 'video_fix') and pay.status = 'released') then
    raise exception 'Reviews are only possible after a completed, paid job' using errcode = '42501';
  end if;

  if p_subject = 'tradesperson' then
    if not (coalesce(private.owns_property(v_issue.property_id), false)
            or (v_issue.tenancy_id is not null and exists (select 1 from public.tenancies t
                 where t.id = v_issue.tenancy_id and t.tenant_profile_id = me))) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    v_subject_business := v_job.assigned_business_id;
  else
    if not coalesce(private.is_business_owner_on_job(p_job_id), false) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    if p_subject = 'landlord' then
      select m.profile_id into v_subject_profile
      from public.organisation_members m join public.properties p on p.organisation_id = m.organisation_id
      where p.id = v_issue.property_id and m.is_lead;
    else
      select t.tenant_profile_id into v_subject_profile from public.tenancies t where t.id = v_issue.tenancy_id;
      if v_subject_profile is null then
        raise exception 'There is no tenant on this job' using errcode = '23514';
      end if;
    end if;
  end if;

  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars' using errcode = '22023';
  end if;
  insert into public.reviews (job_id, author_id, subject_kind, subject_profile_id, subject_business_id, rating, body)
  values (p_job_id, me, p_subject, v_subject_profile, v_subject_business, p_rating, nullif(trim(p_body), ''))
  returning id into v_review;
  return v_review;
exception when unique_violation then
  raise exception 'You have already reviewed this job' using errcode = '23505';
end $$;

-- -----------------------------------------------------------------------------
-- 9. Permissions
-- -----------------------------------------------------------------------------
revoke execute on function public.video_call_access(uuid) from public, anon;
revoke execute on function public.set_video_room(uuid, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.agree_video_fix(uuid) from public, anon;
revoke execute on function public.record_triage(uuid, text, text) from public, anon;
revoke execute on function public.confirm_video_fix(uuid, boolean) from public, anon;
revoke execute on function public.ask_again(uuid) from public, anon;
grant execute on function public.video_call_access(uuid) to authenticated;
grant execute on function public.set_video_room(uuid, text, timestamptz) to service_role;
grant execute on function public.agree_video_fix(uuid) to authenticated;
grant execute on function public.record_triage(uuid, text, text) to authenticated;
grant execute on function public.confirm_video_fix(uuid, boolean) to authenticated;
grant execute on function public.ask_again(uuid) to authenticated;

commit;
