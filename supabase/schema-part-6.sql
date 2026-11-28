-- =============================================================================
-- Beyond DIY - database update for Part 6 (dispatch: job offers, who's coming)
-- Run AFTER schema-part-5.sql. Does not delete any data. Safe to run more than once.
-- =============================================================================

begin;

-- 1. Dispatch "rounds": if nobody accepts, the landlord side can try again and
--    everyone nearby is asked once more. Also "on my way" / "arrived" times.
alter table public.jobs add column if not exists dispatch_round integer not null default 1
  check (dispatch_round between 1 and 10);
alter table public.jobs add column if not exists on_way_at  timestamptz;
alter table public.jobs add column if not exists arrived_at timestamptz;

alter table public.dispatch_offers add column if not exists round integer not null default 1;
alter table public.dispatch_offers drop constraint if exists dispatch_offers_job_id_business_id_key;
create unique index if not exists dispatch_offers_job_business_round on public.dispatch_offers (job_id, business_id, round);

-- Same as Part 0.2, but only skips people already asked IN THIS ROUND.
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
    return null;   -- someone is already being asked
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

-- 2. Expire timed-out offers and ask the next person, for every job. Called by
--    the app's countdown, and (optionally) every minute by Supabase Cron.
create or replace function private.sweep_dispatch() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in
    select distinct o.job_id from public.dispatch_offers o
    join public.jobs j on j.id = o.job_id
    where o.response is null and o.expires_at <= now() and j.status = 'dispatching'
  loop
    update public.dispatch_offers set response = 'expired', responded_at = now()
    where job_id = r.job_id and response is null and expires_at <= now();
    perform private.offer_next(r.job_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- 3. Try again when nobody was free. Landlord side only (owner, assigned manager or
--    team member, or the homeowner). Up to 10 rounds per job.
create or replace function public.retry_dispatch(p_job_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not private.can_manage_property(private.job_property(p_job_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status <> 'no_tradesperson' then
    raise exception 'This job is not waiting for a tradesperson' using errcode = '23514';
  end if;
  if v_job.dispatch_round >= 10 then
    raise exception 'We have tried 10 times. Please contact us and we will help find someone' using errcode = '23514';
  end if;
  update public.jobs set status = 'dispatching', dispatch_round = dispatch_round + 1, updated_at = now() where id = p_job_id;
  perform private.offer_next(p_job_id);
end $$;

-- 4. Where dispatch is up to, for the people who can see the report. Shows who is
--    being asked as "First L." with distance; no contact details.
create or replace function public.dispatch_status(p_job_id uuid)
returns table (job_status public.job_status, dispatch_round integer, asked_name text, asked_distance_km numeric,
               offer_expires_at timestamptz, asked_so_far integer, seconds_per_offer integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.jobs j where j.id = p_job_id and private.can_view_issue(j.issue_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select j.status, j.dispatch_round,
           case when p.full_name is null then null
                else split_part(p.full_name, ' ', 1) || coalesce(' ' || nullif(left(split_part(p.full_name, ' ', 2), 1), '') || '.', '') end,
           o.distance_km, o.expires_at,
           (select count(*)::integer from public.dispatch_offers o2 where o2.job_id = j.id and o2.round = j.dispatch_round),
           private.setting('dispatch_offer_seconds')
    from public.jobs j
    left join public.dispatch_offers o on o.job_id = j.id and o.response is null and o.expires_at > now()
    left join public.trade_businesses b on b.id = o.business_id
    left join public.profiles p on p.id = b.owner_profile_id
    where j.id = p_job_id;
end $$;

-- The countdown in the app can move dispatch on: same people as before, plus anyone
-- who can see the report (e.g. a tenant whose housemate reported it).
create or replace function public.dispatch_tick(p_job_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not (exists (select 1 from public.jobs j where j.id = p_job_id and private.can_view_issue(j.issue_id))
          or exists (select 1 from public.dispatch_offers o join public.trade_businesses b on b.id = o.business_id
                     where o.job_id = p_job_id and b.owner_profile_id = (select auth.uid()))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.dispatch_offers set response = 'expired', responded_at = now()
  where job_id = p_job_id and response is null and expires_at <= now();
  perform private.offer_next(p_job_id);
end $$;

-- 5. Who is coming, with trust signals: name as "First L.", business, verified
--    badges, rating and jobs done. Only after a tradesperson has accepted.
create or replace function public.job_tradesperson(p_job_id uuid)
returns table (attendee_name text, business_name text, eta_minutes integer, accepted_at timestamptz,
               on_way_at timestamptz, arrived_at timestamptz, rating numeric, review_count integer,
               jobs_done integer, id_checked boolean, badges text[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.jobs j where j.id = p_job_id and private.can_view_issue(j.issue_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select split_part(p.full_name, ' ', 1) || coalesce(' ' || nullif(left(split_part(p.full_name, ' ', 2), 1), '') || '.', ''),
           b.trading_name, j.eta_minutes, j.accepted_at, j.on_way_at, j.arrived_at,
           (select round(avg(r.rating)::numeric, 1) from public.reviews r
            where r.subject_business_id = b.id and r.status = 'visible'),
           (select count(*)::integer from public.reviews r where r.subject_business_id = b.id and r.status = 'visible'),
           (select count(*)::integer from public.jobs j2
            where j2.assigned_business_id = b.id and j2.status in ('closed', 'settled_by_dispute_rule')),
           coalesce((select v.status = 'verified' from public.account_verifications v where v.profile_id = p.id), false),
           coalesce((select array_agg(c.kind::text order by c.kind::text) from public.business_credentials c
                     where c.business_id = b.id and c.status = 'verified'
                       and (c.expires_on is null or c.expires_on >= current_date)), '{}')
    from public.jobs j
    join public.trade_businesses b on b.id = j.assigned_business_id
    join public.profiles p on p.id = coalesce(j.assigned_worker_id, b.owner_profile_id)
    where j.id = p_job_id and j.accepted_at is not null;
end $$;

-- 6. The person on the job says "on my way" (with an updated arrival time) or "arrived".
create or replace function public.update_job_progress(p_job_id uuid, p_step text, p_eta_minutes integer default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not private.is_on_job(p_job_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status in ('closed', 'settled_by_dispute_rule', 'cancelled') then
    raise exception 'This job is finished' using errcode = '23514';
  end if;
  if p_step = 'on_way' then
    if v_job.arrived_at is not null then
      raise exception 'You have already arrived' using errcode = '23514';
    end if;
    if p_eta_minutes is not null and (p_eta_minutes < 1 or p_eta_minutes > 600) then
      raise exception 'Arrival time must be 1 to 600 minutes' using errcode = '22023';
    end if;
    update public.jobs set on_way_at = now(), eta_minutes = coalesce(p_eta_minutes, eta_minutes), updated_at = now()
    where id = p_job_id;
  elsif p_step = 'arrived' then
    update public.jobs set arrived_at = coalesce(arrived_at, now()), on_way_at = coalesce(on_way_at, now()), updated_at = now()
    where id = p_job_id;
  else
    raise exception 'Unknown step' using errcode = '22023';
  end if;
end $$;

-- 7. The address is only shown while the job is open. After it is finished, the
--    tradesperson keeps the job record but no longer sees the address or notes.
create or replace function public.job_address(p_job_id uuid)
returns table (address_line1 text, address_line2 text, town text, postcode text, room_name text,
               access_notes text, best_visit_times text, latitude numeric, longitude numeric)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_on_job(p_job_id) then
    raise exception 'The address is shown after you accept the job' using errcode = '42501';
  end if;
  if exists (select 1 from public.jobs j where j.id = p_job_id and j.status in ('closed', 'settled_by_dispute_rule', 'cancelled')) then
    raise exception 'This job is finished, so the address is no longer shown' using errcode = '42501';
  end if;
  return query
    select p.address_line1, p.address_line2, p.town, p.postcode, r.name, n.notes, tp.best_visit_times, p.latitude, p.longitude
    from public.jobs j
    join public.issues i on i.id = j.issue_id
    join public.properties p on p.id = i.property_id
    left join public.rooms r on r.id = i.room_id
    left join public.property_access_notes n on n.property_id = p.id
    left join public.tenant_preferences tp on tp.tenancy_id = i.tenancy_id
    where j.id = p_job_id;
end $$;

-- 8. Only verified, live businesses can switch themselves to "available".
--    (Runs as the caller, so it can tell an app user from an admin.)
create or replace function private.check_availability() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and new.is_available and not old.is_available
     and not private.business_is_live(new.id) then
    raise exception 'You can take jobs once your account and documents are verified' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists check_availability on public.trade_businesses;
create trigger check_availability before update of is_available on public.trade_businesses
  for each row execute function private.check_availability();

-- Permissions for the new functions.
revoke execute on function public.retry_dispatch(uuid) from public, anon;
revoke execute on function public.dispatch_status(uuid) from public, anon;
revoke execute on function public.job_tradesperson(uuid) from public, anon;
revoke execute on function public.update_job_progress(uuid, text, integer) from public, anon;
grant execute on function public.retry_dispatch(uuid) to authenticated;
grant execute on function public.dispatch_status(uuid) to authenticated;
grant execute on function public.job_tradesperson(uuid) to authenticated;
grant execute on function public.update_job_progress(uuid, text, integer) to authenticated;

commit;

-- -----------------------------------------------------------------------------
-- OPTIONAL (recommended before launch): sweep timed-out offers every minute, so
-- dispatch moves on even when nobody has the app open. In Supabase, turn on
-- Integrations > Cron first, then run this once on its own:
--
--   select cron.schedule('bd-dispatch-sweep', '* * * * *', 'select private.sweep_dispatch()');
-- -----------------------------------------------------------------------------
