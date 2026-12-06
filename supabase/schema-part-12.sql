-- =============================================================================
-- Beyond DIY - Part 12a: staff roles, two-factor checks, concerns, auto-pause,
-- suspensions, and everything the staff web dashboard needs.
-- Run after schema-part-11.sql. Safe to run more than once. One file, run as is.
--
-- Staff
--   * Staff accounts have account type 'admin' AND a row in staff_members with a
--     role: super_admin, admin or support. Only a super admin adds staff.
--   * Two-factor: when the setting staff_mfa_required is 1, every staff action
--     needs a two-factor sign-in (Supabase "aal2"). It starts at 0 so today's
--     phone-app admin keeps working; switch it to 1 (SQL editor only) when the
--     web dashboard with two-factor sign-in is live (Part 12c).
--   * Support is read-only and never sees right-to-work or other ID documents.
-- Concerns and auto-pause (option B, with "Who came?" from Part 12b.4)
--   * Safety with "I felt unsafe / threatened / inappropriate behaviour" pauses the
--     tradesperson's business at once.
--   * "Someone not on the list turned up" asks the business "Who came?" (2 hours).
--     A verified team member clears it; "someone not on this list" or no answer
--     pauses them. (Setting not_on_list_mode: 0 = no pause, 1 = ask, 2 = pause at once.)
--   * Both only if the reporter is on that job (reporting tenant, landlord or their
--     manager), within 7 days of the visit, and hasn't made repeated false reports.
--   * Paused or suspended trades get no new jobs. Today's booked jobs are flagged,
--     not cancelled. A suspended person can sign in to see why and ask for a review,
--     but can't report, quote, pay, review or take jobs.
--   * Staff never delete: they pause, lift, hide or close, always with a reason.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Staff
-- -----------------------------------------------------------------------------
create table if not exists public.staff_members (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  role       text not null check (role in ('super_admin', 'admin', 'support')),
  added_by   uuid references public.profiles (id) on delete set null,
  added_at   timestamptz not null default now(),
  removed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.staff_members enable row level security;   -- no direct access; functions only

-- Everyone who is already an admin (from Part 11) becomes a super admin.
insert into public.staff_members (profile_id, role)
select p.id, 'super_admin' from public.profiles p where p.account_type = 'admin'
on conflict (profile_id) do nothing;

insert into public.app_settings (key, int_value, description) values
  ('staff_mfa_required', 0, '1 = staff must sign in with two-factor (authenticator app) to do anything. Change in the SQL editor only. Switch on when the web dashboard is live.'),
  ('concerns_per_day', 5, 'How many concerns one person can send in 24 hours.'),
  ('auto_pause_window_days', 7, 'A report can pause a tradesperson only within this many days of the visit.'),
  ('false_reports_before_block', 2, 'After this many reports judged false, a person''s reports no longer pause anyone.'),
  ('not_on_list_mode', 1, '"Someone not on the list" reports: 0 = never pause, 1 = ask the tradesperson who came (pause if not answered or not verified), 2 = pause at once.'),
  ('who_came_minutes', 120, 'How long a tradesperson has to say who attended before they are paused.')
on conflict (key) do nothing;

-- The staff member's role, or null. Needs two-factor when staff_mfa_required = 1.
create or replace function private.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select s.role
  from public.staff_members s join public.profiles p on p.id = s.profile_id
  where s.profile_id = (select auth.uid()) and s.removed_at is null and p.account_type = 'admin'
    and (coalesce(private.setting('staff_mfa_required'), 0) = 0
         or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2')
$$;

-- Stops unless the caller has at least this role (support < admin < super_admin).
create or replace function private.require_staff(p_min text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_role text := private.staff_role();
begin
  if v_role is null
     or (p_min = 'admin' and v_role not in ('admin', 'super_admin'))
     or (p_min = 'super_admin' and v_role <> 'super_admin') then
    raise exception using errcode = '42501', message = 'Not allowed';
  end if;
  return v_role;
end $$;

-- Part 11's super-admin checks now use the staff role (and two-factor when it is on).
create or replace function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.staff_role() = 'super_admin', false)
$$;

-- Two-factor can only be switched in the SQL editor, never from the app.
create or replace function public.admin_set_setting(p_key text, p_value integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  if p_key = 'staff_mfa_required' then raise exception using errcode = 'P0001', message = 'Two-factor can only be changed in the SQL editor'; end if;
  if p_value is null or p_value not between 0 and 10000000 then raise exception using errcode = 'P0001', message = 'Enter a whole number from 0'; end if;
  if p_key like '%\_bps' and p_value > 10000 then raise exception using errcode = 'P0001', message = 'Percentages are in basis points: 10000 = 100%'; end if;
  if p_key in ('plan_limits_enforced', 'video_triage_required') and p_value > 1 then raise exception using errcode = 'P0001', message = 'Use 1 for on or 0 for off'; end if;
  if p_key = 'not_on_list_mode' and p_value > 2 then raise exception using errcode = 'P0001', message = 'Use 0 (never pause), 1 (ask who came) or 2 (pause at once)'; end if;
  if p_key = 'who_came_minutes' and p_value not between 15 and 1440 then raise exception using errcode = 'P0001', message = 'Between 15 minutes and 24 hours (1440)'; end if;
  update public.app_settings set int_value = p_value where key = p_key;
  if not found then raise exception using errcode = 'P0001', message = 'Setting not found'; end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Suspensions (a "pause" is automatic; a "suspension" is decided by staff)
-- -----------------------------------------------------------------------------
create table if not exists public.account_suspensions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid references public.profiles (id) on delete cascade,
  business_id  uuid references public.trade_businesses (id) on delete cascade,
  kind         text not null check (kind in ('pause', 'suspension')),
  source       text not null check (source in ('auto', 'staff')),
  reason       text not null check (length(trim(reason)) between 5 and 1000),   -- internal
  concern_id   uuid,
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz,
  lifted_at    timestamptz,
  lifted_by    uuid references public.profiles (id) on delete set null,
  lift_reason  text check (lift_reason is null or length(trim(lift_reason)) between 5 and 1000),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  check ((profile_id is null) <> (business_id is null)),
  check (ends_at is null or ends_at > starts_at),
  check ((lifted_at is null) = (lift_reason is null))
);
create index if not exists suspensions_profile on public.account_suspensions (profile_id) where lifted_at is null;
create index if not exists suspensions_business on public.account_suspensions (business_id) where lifted_at is null;
alter table public.account_suspensions enable row level security;

create table if not exists public.suspension_appeals (
  id            uuid primary key default gen_random_uuid(),
  suspension_id uuid not null references public.account_suspensions (id) on delete cascade,
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  message       text not null check (length(trim(message)) between 10 and 2000),
  status        text not null default 'open' check (status in ('open', 'answered')),
  created_at    timestamptz not null default now()
);
create unique index if not exists appeals_one_open on public.suspension_appeals (suspension_id) where status = 'open';
alter table public.suspension_appeals enable row level security;

create or replace function private.is_suspended(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_suspensions s
                 where s.profile_id = p_profile and s.lifted_at is null and s.starts_at <= now()
                   and (s.ends_at is null or s.ends_at > now()))
$$;

create or replace function private.business_suspended(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_suspensions s
                 where s.business_id = p_business and s.lifted_at is null and s.starts_at <= now()
                   and (s.ends_at is null or s.ends_at > now()))
$$;

-- A person is blocked if they, or the business they own or work for, are paused or suspended.
create or replace function private.actor_blocked(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_profile is not null and (
    private.is_suspended(p_profile)
    or exists (select 1 from public.trade_businesses b where b.owner_profile_id = p_profile and private.business_suspended(b.id))
    or exists (select 1 from public.worker_links w where w.worker_profile_id = p_profile and w.status = 'active'
               and private.business_suspended(w.business_id)))
$$;

-- Paused or suspended businesses get no new jobs (dispatch uses this everywhere).
create or replace function private.business_is_live(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trade_businesses b
    join public.account_verifications v on v.profile_id = b.owner_profile_id
    join public.profiles p on p.id = b.owner_profile_id
    where b.id = p_business and b.verification_status = 'verified' and v.status = 'verified' and p.deleted_at is null
  ) and not private.business_suspended(p_business)
    and not private.is_suspended((select b.owner_profile_id from public.trade_businesses b where b.id = p_business))
$$;

-- Blocks the actions a suspended person can't take (reporting, quoting, paying, reviewing, accepting jobs).
create or replace function private.block_suspended_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and private.actor_blocked((select auth.uid())) then
    raise exception using errcode = 'P0001', message = 'Your account is paused, so you can''t do this right now. See Account for details.';
  end if;
  return new;
end $$;

drop trigger if exists block_suspended on public.issues;
create trigger block_suspended before insert on public.issues for each row execute function private.block_suspended_actor();
drop trigger if exists block_suspended on public.quotes;
create trigger block_suspended before insert on public.quotes for each row execute function private.block_suspended_actor();
drop trigger if exists block_suspended on public.payments;
create trigger block_suspended before insert on public.payments for each row execute function private.block_suspended_actor();
drop trigger if exists block_suspended on public.reviews;
create trigger block_suspended before insert on public.reviews for each row execute function private.block_suspended_actor();
drop trigger if exists block_suspended on public.dispatch_offers;
create trigger block_suspended before update of response on public.dispatch_offers
  for each row when (new.response = 'accepted') execute function private.block_suspended_actor();

-- A paused worker can't be sent to a job.
create or replace function private.block_suspended_worker() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_worker_id is not null and new.assigned_worker_id is distinct from old.assigned_worker_id
     and private.actor_blocked(new.assigned_worker_id) then
    raise exception using errcode = 'P0001', message = 'That worker''s account is paused. Choose someone else.';
  end if;
  return new;
end $$;
drop trigger if exists block_suspended_worker on public.jobs;
create trigger block_suspended_worker before update of assigned_worker_id on public.jobs
  for each row execute function private.block_suspended_worker();

-- Jobs booked with a paused business are flagged for the landlord and staff.
alter table public.jobs add column if not exists safety_flag_concern_id uuid;

-- -----------------------------------------------------------------------------
-- 3. Concerns
-- -----------------------------------------------------------------------------
create table if not exists public.concerns (
  id                  uuid primary key default gen_random_uuid(),
  reporter_id         uuid references public.profiles (id) on delete set null,
  category            text not null check (category in ('not_on_list', 'safety', 'behaviour', 'fraud', 'faulty_parts')),
  felt_unsafe         boolean not null default false,
  job_id              uuid references public.jobs (id) on delete set null,
  subject_business_id uuid references public.trade_businesses (id) on delete set null,
  subject_profile_id  uuid references public.profiles (id) on delete set null,
  details             text not null check (length(trim(details)) between 10 and 2000),
  files               text[] not null default '{}' check (cardinality(files) <= 6),
  priority            text not null default 'normal' check (priority in ('urgent', 'normal')),
  status              text not null default 'open' check (status in ('open', 'investigating', 'resolved')),
  paused              boolean not null default false,   -- this report paused the tradesperson automatically
  assigned_to         uuid references public.profiles (id) on delete set null,
  outcome             text check (outcome is null or outcome in ('no_action', 'warning', 'suspended', 'restored', 'false_report')),
  outcome_note        text check (outcome_note is null or length(trim(outcome_note)) between 5 and 2000),
  resolved_at         timestamptz,
  reporter_notified_at timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check ((status = 'resolved') = (outcome is not null))
);
create index if not exists concerns_status on public.concerns (status, priority, created_at);

-- "Who came?" (Part 12b.4)
alter table public.concerns
  add column if not exists who_came_due_at      timestamptz,
  add column if not exists who_came_answered_at timestamptz,
  add column if not exists who_came_answer      text check (who_came_answer is null or who_came_answer in ('verified_team', 'not_listed')),
  add column if not exists who_came_worker_id   uuid references public.profiles (id) on delete set null;
create index if not exists concerns_who_came_open on public.concerns (subject_business_id)
  where who_came_due_at is not null and who_came_answered_at is null and status <> 'resolved';

-- A business is also paused while a "Who came?" question is overdue and unanswered.
-- (Worked out when asked, so it applies the moment the deadline passes, with no scheduled job.)
create or replace function private.business_suspended(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_suspensions s
                 where s.business_id = p_business and s.lifted_at is null and s.starts_at <= now()
                   and (s.ends_at is null or s.ends_at > now()))
      or exists (select 1 from public.concerns c
                 where c.subject_business_id = p_business and c.who_came_due_at is not null and c.who_came_due_at < now()
                   and c.who_came_answered_at is null and c.status <> 'resolved')
$$;
create index if not exists concerns_reporter on public.concerns (reporter_id);
alter table public.concerns enable row level security;

create table if not exists public.concern_notes (
  id         uuid primary key default gen_random_uuid(),
  concern_id uuid not null references public.concerns (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null,
  body       text not null check (length(trim(body)) between 2 and 2000),
  created_at timestamptz not null default now()
);
alter table public.concern_notes enable row level security;

-- Private logs: who opened which document or personal details, and why.
create table if not exists private.staff_access_log (
  id          bigint generated always as identity primary key,
  staff_id    uuid not null,
  kind        text not null check (kind in ('document', 'person')),
  bucket      text,
  path        text,
  subject_id  uuid,
  reason      text not null check (length(trim(reason)) between 5 and 300),
  happened_at timestamptz not null default now()
);
create index if not exists staff_access_doc on private.staff_access_log (staff_id, path, happened_at);

-- Photos attached to a concern: private bucket, each person uploads to their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('concern-evidence', 'concern-evidence', false, 10485760, array['image/jpeg', 'image/png', 'image/heic'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bd concern upload own" on storage.objects;
create policy "bd concern upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'concern-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "bd concern read own" on storage.objects;
create policy "bd concern read own" on storage.objects for select to authenticated
  using (bucket_id = 'concern-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Staff can open a private file only right after logging why (staff_open_document), for 10 minutes.
-- Support can open concern photos and job photos, never ID or right-to-work documents.
drop policy if exists "bd staff read logged documents" on storage.objects;
create policy "bd staff read logged documents" on storage.objects for select to authenticated
  using (
    bucket_id in ('concern-evidence', 'job-media', 'verification-evidence')
    and private.staff_role() is not null
    and (bucket_id <> 'verification-evidence' or private.staff_role() in ('admin', 'super_admin'))
    and exists (select 1 from private.staff_access_log l
                where l.staff_id = (select auth.uid()) and l.kind = 'document' and l.bucket = bucket_id
                  and l.path = name and l.happened_at > now() - interval '10 minutes'));

-- Can this person's report pause someone? (Not after repeated false reports.)
create or replace function private.reporter_can_pause(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.concerns c where c.reporter_id = p_profile and c.outcome = 'false_report')
         < coalesce(private.setting('false_reports_before_block'), 2)
$$;

-- Report a concern. Returns the concern id.
create or replace function public.submit_concern(p_category text, p_job_id uuid, p_details text,
                                                 p_felt_unsafe boolean default false, p_files text[] default '{}')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); v_job public.jobs; v_issue public.issues; v_on_job boolean := false; v_trade_side boolean := false;
        v_eligible boolean := false; v_ask boolean := false; v_mode integer;
        v_id uuid; v_pause boolean := false; v_files text[]; v_window integer;
begin
  if me is null then raise exception using errcode = '42501', message = 'Not allowed'; end if;
  if p_category not in ('not_on_list', 'safety', 'behaviour', 'fraud', 'faulty_parts') then
    raise exception using errcode = 'P0001', message = 'Choose what kind of concern it is';
  end if;
  if length(trim(coalesce(p_details, ''))) not between 10 and 2000 then
    raise exception using errcode = 'P0001', message = 'Tell us what happened (at least 10 characters)';
  end if;
  if (select count(*) from public.concerns c where c.reporter_id = me and c.created_at > now() - interval '24 hours')
     >= coalesce(private.setting('concerns_per_day'), 5) then
    raise exception using errcode = 'P0001', message = 'You have sent several reports today. If someone is in danger, call 999.';
  end if;

  select coalesce(array_agg(f), '{}') into v_files from unnest(coalesce(p_files, '{}')) f where f is not null;
  if cardinality(v_files) > 6 then raise exception using errcode = 'P0001', message = 'Add up to 6 photos'; end if;
  if exists (select 1 from unnest(v_files) f where f !~ ('^' || me::text || '/[A-Za-z0-9._-]{1,120}$')) then
    raise exception using errcode = 'P0001', message = 'Those photos couldn''t be attached. Please add them again.';
  end if;

  if p_job_id is not null then
    select * into v_job from public.jobs where id = p_job_id;
    if v_job.id is null then raise exception using errcode = 'P0001', message = 'Job not found'; end if;
    select * into v_issue from public.issues where id = v_job.issue_id;
    -- On the customer side of this job: the person who reported the problem, or the property's landlord or manager.
    v_on_job := coalesce(v_issue.reported_by = me, false) or private.can_manage_property(v_issue.property_id);
    -- Or on the trade side: the business owner or the worker sent. Their reports are about the customer and never pause anyone.
    v_trade_side := not v_on_job and (coalesce(v_job.assigned_worker_id = me, false)
                    or exists (select 1 from public.trade_businesses b where b.id = v_job.assigned_business_id and b.owner_profile_id = me));
    if not v_on_job and not v_trade_side then raise exception using errcode = '42501', message = 'Not allowed'; end if;
  end if;

  v_window := coalesce(private.setting('auto_pause_window_days'), 7);
  v_eligible := v_on_job and v_job.assigned_business_id is not null
                and coalesce(v_job.arrived_at, v_job.accepted_at, v_job.created_at) > now() - make_interval(days => v_window)
                and private.reporter_can_pause(me);
  v_mode := coalesce(private.setting('not_on_list_mode'), 1);
  -- Harassment or feeling unsafe: pause at once. "Not on the list": ask who came (or follow the setting).
  v_pause := v_eligible and ((p_category = 'safety' and coalesce(p_felt_unsafe, false)) or (p_category = 'not_on_list' and v_mode = 2));
  v_ask := v_eligible and p_category = 'not_on_list' and v_mode = 1;

  insert into public.concerns (reporter_id, category, felt_unsafe, job_id, subject_business_id, subject_profile_id,
                               details, files, priority, paused)
  values (me, p_category, coalesce(p_felt_unsafe, false), v_job.id,
          case when v_trade_side then null else v_job.assigned_business_id end,
          case when v_trade_side then v_issue.reported_by else v_job.assigned_worker_id end,
          trim(p_details), v_files,
          case when p_category in ('not_on_list', 'safety') or v_pause then 'urgent' else 'normal' end, v_pause)
  returning id into v_id;

  if v_ask then
    update public.concerns set who_came_due_at = now() + make_interval(mins => coalesce(private.setting('who_came_minutes'), 120))
    where id = v_id;
  end if;

  if v_pause or v_ask then
    if v_pause and not exists (select 1 from public.account_suspensions s where s.business_id = v_job.assigned_business_id
                               and s.lifted_at is null and (s.ends_at is null or s.ends_at > now())) then
      insert into public.account_suspensions (business_id, kind, source, reason, concern_id)
      values (v_job.assigned_business_id, 'pause', 'auto',
              format('Automatic pause: %s report on job %s', replace(p_category, '_', ' '), v_job.job_code), v_id);
    end if;
    -- Flag today's and upcoming booked jobs with this business (not cancelled).
    update public.jobs set safety_flag_concern_id = v_id
    where assigned_business_id = v_job.assigned_business_id and closed_at is null
      and status in ('accepted', 'service_fee_quoted', 'service_fee_held', 'parts_quoted', 'parts_accepted', 'video_fix_pending');
  end if;
  return v_id;
end $$;

-- Who a report can be about: the signed-in person's recent jobs (last 60 days), shown on the Report a concern screen.
-- Customers see the tradesperson; tradespeople see the customer's first name. Nobody sees anyone they haven't dealt with.
create or replace function public.my_concern_targets()
returns table (job_id uuid, job_code text, side text, title text, subtitle text, happened_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select j.id, j.job_code,
         case when (i.reported_by = (select auth.uid()) or private.can_manage_property(i.property_id)) then 'customer' else 'trade' end,
         case when (i.reported_by = (select auth.uid()) or private.can_manage_property(i.property_id))
              then coalesce(b.trading_name, 'Tradesperson') || coalesce(' · ' || private.short_name(j.assigned_worker_id), '')
              else 'Customer: ' || coalesce(private.short_name(i.reported_by), 'the customer') end,
         ic.label || ' · ' || pr.postcode,
         coalesce(j.arrived_at, j.accepted_at, j.created_at)
  from public.jobs j
  join public.issues i on i.id = j.issue_id
  join public.properties pr on pr.id = i.property_id
  left join public.issue_categories ic on ic.code = i.category_code
  left join public.trade_businesses b on b.id = j.assigned_business_id
  where j.assigned_business_id is not null
    and coalesce(j.arrived_at, j.accepted_at, j.created_at) > now() - interval '60 days'
    and (i.reported_by = (select auth.uid())
         or private.can_manage_property(i.property_id)
         or j.assigned_worker_id = (select auth.uid())
         or b.owner_profile_id = (select auth.uid()))
  order by coalesce(j.arrived_at, j.accepted_at, j.created_at) desc
  limit 20
$$;

-- A reporter's own concerns (status only; staff notes are internal).
-- (Dropped first because Part 12b.3 added columns; re-running is safe.)
drop function if exists public.my_concerns();
drop function if exists public.my_concern_detail(uuid);

-- "Who came?" progress, as the reporter sees it: asked, confirmed, not_listed, overdue, or null.
create or replace function private.who_came_status(c public.concerns) returns text
language sql stable set search_path = '' as $$
  select case when c.who_came_due_at is null then null
              when c.who_came_answer = 'verified_team' then 'confirmed'
              when c.who_came_answer = 'not_listed' then 'not_listed'
              when c.status = 'resolved' then null
              when c.who_came_due_at < now() then 'overdue'
              else 'asked' end
$$;

create or replace function public.my_concerns()
returns table (id uuid, category text, status text, job_code text, created_at timestamptz, resolved_at timestamptz,
               paused boolean, about text, who_came text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.category, c.status, j.job_code, c.created_at, c.resolved_at,
         c.paused or c.who_came_answer = 'not_listed' or private.who_came_status(c) = 'overdue',
         coalesce(b.trading_name, case when c.subject_profile_id is not null then 'Customer: ' || private.short_name(c.subject_profile_id) end),
         private.who_came_status(c)
  from public.concerns c
  left join public.jobs j on j.id = c.job_id
  left join public.trade_businesses b on b.id = c.subject_business_id
  where c.reporter_id = (select auth.uid())
  order by c.created_at desc
$$;

-- One of my reports, with what I wrote. Never shows staff notes or the outcome note.
create or replace function public.my_concern_detail(p_id uuid)
returns table (id uuid, category text, felt_unsafe boolean, status text, details text, photos integer, job_code text,
               about text, paused boolean, created_at timestamptz, resolved_at timestamptz, still_paused boolean,
               who_came text, who_came_due_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.category, c.felt_unsafe, c.status, c.details, cardinality(c.files), j.job_code,
         coalesce(b.trading_name, case when c.subject_profile_id is not null then 'Customer: ' || private.short_name(c.subject_profile_id) end),
         c.paused, c.created_at, c.resolved_at,
         exists (select 1 from public.account_suspensions s where s.concern_id = c.id and s.lifted_at is null)
           or private.who_came_status(c) = 'overdue',
         private.who_came_status(c), c.who_came_due_at
  from public.concerns c
  left join public.jobs j on j.id = c.job_id
  left join public.trade_businesses b on b.id = c.subject_business_id
  where c.id = p_id and c.reporter_id = (select auth.uid())
$$;

-- "Who came?" questions waiting for this business owner. Never shows who reported it.
create or replace function public.my_who_came_requests()
returns table (concern_id uuid, job_code text, visit_at timestamptz, due_at timestamptz, overdue boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, j.job_code, coalesce(j.arrived_at, j.accepted_at), c.who_came_due_at, c.who_came_due_at < now()
  from public.concerns c
  join public.trade_businesses b on b.id = c.subject_business_id
  left join public.jobs j on j.id = c.job_id
  where b.owner_profile_id = (select auth.uid()) and c.who_came_due_at is not null
    and c.who_came_answered_at is null and c.status <> 'resolved'
  order by c.who_came_due_at
$$;

-- The people a business owner can name: themselves and their verified, active workers.
create or replace function public.my_verified_team()
returns table (profile_id uuid, name text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, true from public.profiles p
  where p.id = (select auth.uid()) and exists (select 1 from public.trade_businesses b where b.owner_profile_id = p.id)
  union all
  select w.worker_profile_id, p.full_name, false
  from public.worker_links w join public.trade_businesses b on b.id = w.business_id
  join public.profiles p on p.id = w.worker_profile_id
  join public.account_verifications v on v.profile_id = w.worker_profile_id
  where b.owner_profile_id = (select auth.uid()) and w.status = 'active' and v.status = 'verified'
$$;

-- The owner answers "Who came?". A verified team member clears it (staff still review the report);
-- "someone not on this list" pauses the business until staff decide.
create or replace function public.answer_who_came(p_concern_id uuid, p_worker_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); v_c public.concerns; v_ok boolean;
begin
  select c.* into v_c from public.concerns c join public.trade_businesses b on b.id = c.subject_business_id
  where c.id = p_concern_id and b.owner_profile_id = me for update of c;
  if v_c.id is null then raise exception using errcode = '42501', message = 'Not allowed'; end if;
  if v_c.who_came_due_at is null or v_c.who_came_answered_at is not null or v_c.status = 'resolved' then
    raise exception using errcode = 'P0001', message = 'This has already been answered';
  end if;
  v_ok := p_worker_id is not null and exists (select 1 from public.my_verified_team() t where t.profile_id = p_worker_id);
  if p_worker_id is not null and not v_ok then
    raise exception using errcode = 'P0001', message = 'Choose someone from your verified team, or "Someone not on this list"';
  end if;

  update public.concerns set who_came_answered_at = now(), who_came_worker_id = p_worker_id,
    who_came_answer = case when v_ok then 'verified_team' else 'not_listed' end,
    priority = case when v_ok then 'normal' else 'urgent' end
  where id = v_c.id;

  if v_ok then
    -- The person was on their verified team: the job is no longer flagged.
    update public.jobs set safety_flag_concern_id = null where safety_flag_concern_id = v_c.id;
    return 'cleared';
  end if;
  if not exists (select 1 from public.account_suspensions s where s.business_id = v_c.subject_business_id
                 and s.lifted_at is null and (s.ends_at is null or s.ends_at > now())) then
    insert into public.account_suspensions (business_id, kind, source, reason, concern_id)
    values (v_c.subject_business_id, 'pause', 'auto', 'Automatic pause: the business said someone not on its verified team attended', v_c.id);
  end if;
  update public.concerns set paused = true where id = v_c.id;
  return 'paused';
end $$;

-- What a paused or suspended person sees. Never names who reported them.
create or replace function public.my_suspension()
returns table (suspension_id uuid, kind text, applies_to text, message text, starts_at timestamptz, ends_at timestamptz,
               review_requested boolean)
language sql stable security definer set search_path = '' as $$
  select * from (
  -- An overdue "Who came?" question pauses the business until it's answered.
  (select c.id, 'pause'::text, 'business'::text,
         'Your account is paused because we didn''t hear who attended job ' || coalesce(j.job_code, '') ||
         '. Answer "Who came?" on your Jobs screen and, if it was someone on your verified team, you''re unpaused straight away.',
         c.who_came_due_at, null::timestamptz, false
  from public.concerns c join public.trade_businesses b on b.id = c.subject_business_id left join public.jobs j on j.id = c.job_id
  where c.who_came_due_at < now() and c.who_came_answered_at is null and c.status <> 'resolved'
    and b.owner_profile_id = (select auth.uid())
  order by c.who_came_due_at limit 1)
  union all
  (select s.id, s.kind, case when s.business_id is not null then 'business' else 'account' end,
         case when s.source = 'auto'
              then 'Your account is paused while we look into a report. We aim to respond within 24 hours.'
              else 'Your account is suspended. ' || s.reason end,
         s.starts_at, s.ends_at,
         exists (select 1 from public.suspension_appeals a where a.suspension_id = s.id and a.status = 'open')
  from public.account_suspensions s
  where s.lifted_at is null and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
    and (s.profile_id = (select auth.uid())
         or s.business_id in (select b.id from public.trade_businesses b where b.owner_profile_id = (select auth.uid()))
         or s.business_id in (select w.business_id from public.worker_links w
                              where w.worker_profile_id = (select auth.uid()) and w.status = 'active'))
  order by s.starts_at desc
  limit 1)
  ) x
  limit 1
$$;

create or replace function public.request_suspension_review(p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select m.suspension_id into v_id from public.my_suspension() m;
  if v_id is null then raise exception using errcode = 'P0001', message = 'Your account isn''t paused'; end if;
  if not exists (select 1 from public.account_suspensions s where s.id = v_id) then
    raise exception using errcode = 'P0001', message = 'Answer "Who came?" on your Jobs screen to be unpaused';
  end if;
  if length(trim(coalesce(p_message, ''))) not between 10 and 2000 then
    raise exception using errcode = 'P0001', message = 'Tell us why we should look again (at least 10 characters)';
  end if;
  insert into public.suspension_appeals (suspension_id, profile_id, message) values (v_id, (select auth.uid()), trim(p_message));
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'You have already asked us to look again. We''ll be in touch.';
end $$;

-- -----------------------------------------------------------------------------
-- 4. Staff: who am I, overview
-- -----------------------------------------------------------------------------
-- Works before two-factor so the dashboard can tell staff to finish signing in.
create or replace function public.staff_me()
returns table (role text, full_name text, mfa_required boolean, mfa_done boolean)
language sql stable security definer set search_path = '' as $$
  select s.role, p.full_name, coalesce(private.setting('staff_mfa_required'), 0) = 1,
         coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
  from public.staff_members s join public.profiles p on p.id = s.profile_id
  where s.profile_id = (select auth.uid()) and s.removed_at is null and p.account_type = 'admin'
$$;

create or replace function public.staff_overview()
returns table (open_concerns integer, urgent_concerns integer, paused_now integer, appeals_open integer,
               verifications_waiting integer, credentials_expiring integer, emergencies_open integer,
               jobs_today integer, avg_minutes_to_accept integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('support');
  return query select
    (select count(*)::int from public.concerns c where c.status <> 'resolved'),
    (select count(*)::int from public.concerns c where c.status <> 'resolved' and c.priority = 'urgent'),
    (select count(*)::int from public.account_suspensions s where s.lifted_at is null and (s.ends_at is null or s.ends_at > now())),
    (select count(*)::int from public.suspension_appeals a where a.status = 'open'),
    (select count(*)::int from public.verification_steps v where v.status = 'in_review'),
    (select count(*)::int from public.business_credentials b where b.expires_on between current_date and current_date + 30),
    (select count(*)::int from public.issues i left join public.jobs j on j.issue_id = i.id
     where i.is_emergency and i.status <> 'cancelled' and coalesce(j.closed_at, null) is null and coalesce(j.status::text, '') not in ('closed', 'cancelled')),
    (select count(*)::int from public.jobs j where j.created_at::date = current_date),
    (select round(avg(extract(epoch from (j.accepted_at - j.created_at)) / 60))::int from public.jobs j
     where j.accepted_at is not null and j.created_at > now() - interval '30 days');
end $$;

-- -----------------------------------------------------------------------------
-- 5. Staff: concerns
-- -----------------------------------------------------------------------------
create or replace function public.staff_concerns(p_status text default null)
returns table (id uuid, category text, priority text, status text, paused boolean, job_code text,
               reporter_name text, subject_name text, assigned_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('support');
  return query
  select c.id, c.category, c.priority, c.status, c.paused, j.job_code, r.full_name,
         coalesce(b.trading_name, sp.full_name), a.full_name, c.created_at
  from public.concerns c
  left join public.jobs j on j.id = c.job_id
  left join public.profiles r on r.id = c.reporter_id
  left join public.trade_businesses b on b.id = c.subject_business_id
  left join public.profiles sp on sp.id = c.subject_profile_id
  left join public.profiles a on a.id = c.assigned_to
  where p_status is null or c.status = p_status or (p_status = 'not_resolved' and c.status <> 'resolved')
  order by (c.status = 'resolved'), (c.priority = 'urgent') desc, c.created_at;
end $$;

create or replace function public.staff_concern_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_staff('support');
  select jsonb_build_object(
    'id', c.id, 'category', c.category, 'felt_unsafe', c.felt_unsafe, 'priority', c.priority, 'status', c.status,
    'paused', c.paused, 'details', c.details, 'files', to_jsonb(c.files), 'outcome', c.outcome, 'outcome_note', c.outcome_note,
    'created_at', c.created_at, 'resolved_at', c.resolved_at, 'job_id', c.job_id, 'job_code', j.job_code,
    'reporter_name', r.full_name, 'subject_business_id', c.subject_business_id, 'subject_business', b.trading_name,
    'subject_worker', sp.full_name, 'assigned_name', a.full_name,
    'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.created_at, 'by', np.full_name, 'body', n.body) order by n.created_at)
                       from public.concern_notes n left join public.profiles np on np.id = n.author_id where n.concern_id = c.id), '[]'::jsonb),
    'active_pause_id', (select s.id from public.account_suspensions s where s.concern_id = c.id and s.lifted_at is null limit 1),
    'reporter_false_reports', (select count(*) from public.concerns x where x.reporter_id = c.reporter_id and x.outcome = 'false_report'))
  into v
  from public.concerns c
  left join public.jobs j on j.id = c.job_id
  left join public.profiles r on r.id = c.reporter_id
  left join public.trade_businesses b on b.id = c.subject_business_id
  left join public.profiles sp on sp.id = c.subject_profile_id
  left join public.profiles a on a.id = c.assigned_to
  where c.id = p_id;
  if v is null then raise exception using errcode = 'P0001', message = 'Concern not found'; end if;
  return v;
end $$;

create or replace function public.staff_assign_concern(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('admin');
  update public.concerns set assigned_to = (select auth.uid()), status = case when status = 'open' then 'investigating' else status end
  where id = p_id and status <> 'resolved';
  if not found then raise exception using errcode = 'P0001', message = 'Concern not found or already closed'; end if;
end $$;

create or replace function public.staff_add_concern_note(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('admin');
  if length(trim(coalesce(p_body, ''))) not between 2 and 2000 then raise exception using errcode = 'P0001', message = 'Write a note first'; end if;
  if not exists (select 1 from public.concerns where id = p_id) then raise exception using errcode = 'P0001', message = 'Concern not found'; end if;
  insert into public.concern_notes (concern_id, author_id, body) values (p_id, (select auth.uid()), trim(p_body));
end $$;

-- Close a concern. "suspended" keeps the business off jobs until a staff member lifts it;
-- "no_action", "restored" and "false_report" lift an automatic pause from this concern.
create or replace function public.staff_resolve_concern(p_id uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_c public.concerns;
begin
  perform private.require_staff('admin');
  if p_outcome not in ('no_action', 'warning', 'suspended', 'restored', 'false_report') then
    raise exception using errcode = 'P0001', message = 'Choose an outcome';
  end if;
  if length(trim(coalesce(p_note, ''))) not between 5 and 2000 then
    raise exception using errcode = 'P0001', message = 'Write why (at least 5 characters)';
  end if;
  select * into v_c from public.concerns where id = p_id for update;
  if v_c.id is null or v_c.status = 'resolved' then raise exception using errcode = 'P0001', message = 'Concern not found or already closed'; end if;
  if p_outcome = 'suspended' and v_c.subject_business_id is null then
    raise exception using errcode = 'P0001', message = 'This concern isn''t about a tradesperson. Suspend the account from Look up instead.';
  end if;

  if p_outcome = 'suspended' then
    insert into public.account_suspensions (business_id, kind, source, reason, concern_id, created_by)
    values (v_c.subject_business_id, 'suspension', 'staff', trim(p_note), v_c.id, (select auth.uid()));
  end if;
  -- An automatic pause from this concern ends once staff decide (a staff suspension replaces it).
  update public.account_suspensions
  set lifted_at = now(), lifted_by = (select auth.uid()), lift_reason = 'Concern closed: ' || replace(p_outcome, '_', ' ')
  where concern_id = v_c.id and source = 'auto' and lifted_at is null;
  update public.jobs set safety_flag_concern_id = null where safety_flag_concern_id = v_c.id;

  update public.concerns set status = 'resolved', outcome = p_outcome, outcome_note = trim(p_note), resolved_at = now(),
    assigned_to = coalesce(assigned_to, (select auth.uid()))
  where id = v_c.id;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Staff: suspensions
-- -----------------------------------------------------------------------------
create or replace function public.staff_suspend(p_profile_id uuid, p_business_id uuid, p_reason text, p_ends_at timestamptz default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_staff('admin');
  if (p_profile_id is null) = (p_business_id is null) then raise exception using errcode = 'P0001', message = 'Choose one account or one business'; end if;
  if length(trim(coalesce(p_reason, ''))) not between 5 and 1000 then raise exception using errcode = 'P0001', message = 'Write why (at least 5 characters)'; end if;
  if p_ends_at is not null and p_ends_at <= now() then raise exception using errcode = 'P0001', message = 'The end date must be in the future'; end if;
  if p_profile_id = (select auth.uid()) then raise exception using errcode = 'P0001', message = 'You can''t suspend yourself'; end if;
  if exists (select 1 from public.staff_members s where s.profile_id = p_profile_id and s.removed_at is null) then
    raise exception using errcode = 'P0001', message = 'Staff accounts are managed in Staff, not suspended';
  end if;
  if p_profile_id is not null and not exists (select 1 from public.profiles where id = p_profile_id) then raise exception using errcode = 'P0001', message = 'Account not found'; end if;
  if p_business_id is not null and not exists (select 1 from public.trade_businesses where id = p_business_id) then raise exception using errcode = 'P0001', message = 'Business not found'; end if;
  insert into public.account_suspensions (profile_id, business_id, kind, source, reason, ends_at, created_by)
  values (p_profile_id, p_business_id, 'suspension', 'staff', trim(p_reason), p_ends_at, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.staff_lift_suspension(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('admin');
  if length(trim(coalesce(p_reason, ''))) not between 5 and 1000 then raise exception using errcode = 'P0001', message = 'Write why (at least 5 characters)'; end if;
  update public.account_suspensions set lifted_at = now(), lifted_by = (select auth.uid()), lift_reason = trim(p_reason)
  where id = p_id and lifted_at is null;
  if not found then raise exception using errcode = 'P0001', message = 'Suspension not found or already lifted'; end if;
  update public.suspension_appeals set status = 'answered' where suspension_id = p_id and status = 'open';
  update public.jobs j set safety_flag_concern_id = null
  from public.account_suspensions s where s.id = p_id and j.safety_flag_concern_id = s.concern_id;
end $$;

create or replace function public.staff_suspensions()
returns table (id uuid, kind text, source text, who text, account_type text, reason text, concern_id uuid,
               starts_at timestamptz, ends_at timestamptz, appeal text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('support');
  return query
  select s.id, s.kind, s.source, coalesce(b.trading_name, p.full_name), coalesce(p.account_type::text, 'business'), s.reason, s.concern_id,
         s.starts_at, s.ends_at,
         (select a.message from public.suspension_appeals a where a.suspension_id = s.id and a.status = 'open' limit 1)
  from public.account_suspensions s
  left join public.profiles p on p.id = s.profile_id
  left join public.trade_businesses b on b.id = s.business_id
  where s.lifted_at is null and (s.ends_at is null or s.ends_at > now())
  union all
  -- Paused because "Who came?" wasn't answered in time (ends when they answer or staff close the concern).
  select c.id, 'pause', 'who_came', b.trading_name, 'business', 'No answer to "Who came?" in time', c.id, c.who_came_due_at, null, null
  from public.concerns c join public.trade_businesses b on b.id = c.subject_business_id
  where c.who_came_due_at < now() and c.who_came_answered_at is null and c.status <> 'resolved'
  order by 3 desc, 8;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Staff: verification (replaces doing it in the SQL editor)
-- -----------------------------------------------------------------------------
-- Support sees who is waiting, never the details or documents.
create or replace function public.staff_pending_verifications()
returns table (profile_id uuid, full_name text, account_type text, step text, submitted_at timestamptz, details jsonb, files text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_role text := private.require_staff('support');
begin
  return query
  select v.profile_id, p.full_name, p.account_type::text, v.step, v.submitted_at,
         case when v_role = 'support' then null else v.details end,
         case when v_role = 'support' then null else v.files end
  from public.verification_steps v join public.profiles p on p.id = v.profile_id
  where v.status = 'in_review'
  order by v.submitted_at;
end $$;

create or replace function public.staff_review_verification(p_profile uuid, p_step text, p_approve boolean, p_note text,
                                                            p_rtw_follow_up date default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  perform private.require_staff('admin');
  if not coalesce(p_approve, false) and length(trim(coalesce(p_note, ''))) < 5 then
    raise exception using errcode = 'P0001', message = 'Tell them what to fix (at least 5 characters)';
  end if;
  if not exists (select 1 from public.verification_steps v where v.profile_id = p_profile and v.step = p_step and v.status = 'in_review') then
    raise exception using errcode = 'P0001', message = 'Nothing waiting for review for that step';
  end if;
  select full_name into v_name from public.profiles where id = (select auth.uid());
  -- For right-to-work, the check is recorded with the staff member's name.
  return private.review_step(p_profile, p_step, coalesce(p_approve, false),
                             coalesce(nullif(trim(p_note), ''), 'Checked by ' || coalesce(v_name, 'Beyond DIY')), p_rtw_follow_up);
end $$;

create or replace function public.staff_expiring_credentials(p_days integer default 30)
returns table (business_id uuid, trading_name text, kind text, reference text, expires_on date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('support');
  return query
  select c.business_id, b.trading_name, c.kind::text, c.reference, c.expires_on
  from public.business_credentials c join public.trade_businesses b on b.id = c.business_id
  where c.expires_on between current_date - 30 and current_date + least(greatest(coalesce(p_days, 30), 1), 365)
  order by c.expires_on;
end $$;

-- Staff log why they are opening a private file, then the storage rules let them open it for 10 minutes.
create or replace function public.staff_open_document(p_bucket text, p_path text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_role text := private.require_staff('support');
begin
  if p_bucket not in ('concern-evidence', 'job-media', 'verification-evidence') then raise exception using errcode = 'P0001', message = 'Unknown file'; end if;
  if p_bucket = 'verification-evidence' and v_role = 'support' then raise exception using errcode = '42501', message = 'Not allowed'; end if;
  if length(trim(coalesce(p_reason, ''))) not between 5 and 300 then raise exception using errcode = 'P0001', message = 'Write why you need to open it (at least 5 characters)'; end if;
  if length(coalesce(p_path, '')) not between 3 and 300 or p_path !~ '^[A-Za-z0-9/._-]+$' or p_path like '%..%' then raise exception using errcode = 'P0001', message = 'Unknown file'; end if;
  insert into private.staff_access_log (staff_id, kind, bucket, path, reason) values ((select auth.uid()), 'document', p_bucket, p_path, trim(p_reason));
end $$;

-- -----------------------------------------------------------------------------
-- 8. Staff: reviews and disputes
-- -----------------------------------------------------------------------------
create or replace function public.staff_reported_reviews()
returns table (review_id uuid, job_code text, author text, subject text, rating integer, body text, status text,
               reports integer, reasons text[], moderation_reason text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('support');
  return query
  select r.id, j.job_code, a.full_name, coalesce(b.trading_name, sp.full_name), r.rating::int, r.body, r.status::text,
         (select count(*)::int from public.review_reports x where x.review_id = r.id),
         array(select x.reason from public.review_reports x where x.review_id = r.id order by x.created_at),
         r.moderation_reason
  from public.reviews r
  join public.jobs j on j.id = r.job_id
  left join public.profiles a on a.id = r.author_id
  left join public.trade_businesses b on b.id = r.subject_business_id
  left join public.profiles sp on sp.id = r.subject_profile_id
  where exists (select 1 from public.review_reports x where x.review_id = r.id) or r.status = 'hidden'
  order by (r.status = 'hidden'), r.created_at desc;
end $$;

create or replace function public.staff_moderate_review(p_review_id uuid, p_hide boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('admin');
  if length(trim(coalesce(p_reason, ''))) not between 5 and 500 then raise exception using errcode = 'P0001', message = 'Write why (at least 5 characters)'; end if;
  update public.reviews
  set status = case when coalesce(p_hide, false) then 'hidden'::public.review_status else 'visible'::public.review_status end,
      moderation_reason = trim(p_reason), moderated_at = now()
  where id = p_review_id;
  if not found then raise exception using errcode = 'P0001', message = 'Review not found'; end if;
end $$;

create or replace function public.staff_disputes()
returns table (id uuid, job_code text, opened_by text, reason text, service_paid_pence integer, kept_pence integer,
               tradesperson_share_pence integer, platform_share_pence integer, refunded_pence integer, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('support');
  return query
  select d.id, j.job_code, p.full_name, d.reason, d.service_paid_pence, d.kept_pence, d.tradesperson_share_pence,
         d.platform_share_pence, d.refunded_pence, d.created_at
  from public.disputes d join public.jobs j on j.id = d.job_id left join public.profiles p on p.id = d.opened_by
  order by d.created_at desc;
end $$;

-- -----------------------------------------------------------------------------
-- 9. Staff: look up (names only; opening personal details is logged with a reason)
-- -----------------------------------------------------------------------------
create or replace function public.staff_search(p_query text)
returns table (kind text, id uuid, title text, subtitle text)
language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(trim(coalesce(p_query, '')));
begin
  perform private.require_staff('support');
  if length(q) < 3 then raise exception using errcode = 'P0001', message = 'Type at least 3 characters'; end if;
  q := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  (select 'person'::text, p.id, p.full_name, p.account_type::text from public.profiles p
   where p.deleted_at is null and (lower(p.full_name) like q or lower(p.email) like q) limit 20)
  union all
  (select 'business', b.id, b.trading_name, 'Trade business' from public.trade_businesses b where lower(b.trading_name) like q limit 20)
  union all
  (select 'job', j.id, j.job_code, j.status::text from public.jobs j where lower(j.job_code) like q limit 20)
  union all
  (select 'property', pr.id, coalesce(pr.nickname, pr.address_line1), pr.postcode from public.properties pr
   where pr.deleted_at is null and (lower(pr.postcode) like q or lower(pr.address_line1) like q or lower(coalesce(pr.nickname, '')) like q) limit 20);
end $$;

create or replace function public.staff_person_detail(p_profile_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_staff('support');
  if length(trim(coalesce(p_reason, ''))) not between 5 and 300 then raise exception using errcode = 'P0001', message = 'Write why you need to see this (at least 5 characters)'; end if;
  insert into private.staff_access_log (staff_id, kind, subject_id, reason) values ((select auth.uid()), 'person', p_profile_id, trim(p_reason));
  select jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'account_type', p.account_type, 'joined', p.created_at,
    'verification', (select v.status from public.account_verifications v where v.profile_id = p.id),
    'business', (select jsonb_build_object('id', b.id, 'trading_name', b.trading_name, 'status', b.verification_status)
                 from public.trade_businesses b where b.owner_profile_id = p.id),
    'blocked', private.actor_blocked(p.id),
    'concerns_about', (select count(*) from public.concerns c where c.subject_profile_id = p.id
                       or c.subject_business_id in (select b.id from public.trade_businesses b where b.owner_profile_id = p.id)),
    'concerns_made', (select count(*) from public.concerns c where c.reporter_id = p.id),
    'false_reports', (select count(*) from public.concerns c where c.reporter_id = p.id and c.outcome = 'false_report'))
  into v from public.profiles p where p.id = p_profile_id;
  if v is null then raise exception using errcode = 'P0001', message = 'Account not found'; end if;
  return v;
end $$;

create or replace function public.staff_job_detail(p_job_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_staff('support');
  select jsonb_build_object(
    'id', j.id, 'job_code', j.job_code, 'status', j.status, 'trade', j.required_trade, 'emergency', i.is_emergency,
    'category', i.category_code, 'postcode', pr.postcode, 'business', b.trading_name, 'business_id', b.id,
    'created_at', j.created_at, 'accepted_at', j.accepted_at, 'arrived_at', j.arrived_at, 'closed_at', j.closed_at,
    'safety_flag', j.safety_flag_concern_id is not null,
    'concerns', (select count(*) from public.concerns c where c.job_id = j.id),
    'disputed', exists (select 1 from public.disputes d where d.job_id = j.id))
  into v
  from public.jobs j join public.issues i on i.id = j.issue_id join public.properties pr on pr.id = i.property_id
  left join public.trade_businesses b on b.id = j.assigned_business_id
  where j.id = p_job_id;
  if v is null then raise exception using errcode = 'P0001', message = 'Job not found'; end if;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 10. Super admin: staff and the audit log
-- -----------------------------------------------------------------------------
create or replace function public.staff_list()
returns table (profile_id uuid, full_name text, email text, role text, added_at timestamptz, removed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('super_admin');
  return query select s.profile_id, p.full_name, p.email, s.role, s.added_at, s.removed_at
  from public.staff_members s join public.profiles p on p.id = s.profile_id
  order by (s.removed_at is not null), s.role, p.full_name;
end $$;

-- Adds a staff member. They must already have a confirmed account that isn't used for anything else
-- (sign up as a Manager with a work email, then add it here).
create or replace function public.staff_add(p_email text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_p public.profiles;
begin
  perform private.require_staff('super_admin');
  if p_role not in ('super_admin', 'admin', 'support') then raise exception using errcode = 'P0001', message = 'Choose a role'; end if;
  select * into v_p from public.profiles where lower(email) = lower(trim(coalesce(p_email, ''))) and deleted_at is null;
  if v_p.id is null or not exists (select 1 from auth.users u where u.id = v_p.id and u.email_confirmed_at is not null) then
    raise exception using errcode = 'P0001', message = 'No confirmed account with that email. Ask them to sign up as a Manager first.';
  end if;
  if v_p.account_type not in ('manager', 'admin')
     or exists (select 1 from public.manager_links l where l.manager_profile_id = v_p.id and l.status in ('invited', 'requested', 'active'))
     or exists (select 1 from public.organisation_members m where m.profile_id = v_p.id) then
    raise exception using errcode = 'P0001', message = 'Use a separate account for staff: sign up as a Manager with a work email, then add it here.';
  end if;
  update public.profiles set account_type = 'admin' where id = v_p.id;
  insert into public.staff_members (profile_id, role, added_by) values (v_p.id, p_role, (select auth.uid()))
  on conflict (profile_id) do update set role = excluded.role, removed_at = null, added_by = excluded.added_by, added_at = now();
  return v_p.id;
end $$;

create or replace function public.staff_change_role(p_profile_id uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('super_admin');
  if p_role not in ('super_admin', 'admin', 'support') then raise exception using errcode = 'P0001', message = 'Choose a role'; end if;
  if p_profile_id = (select auth.uid()) then raise exception using errcode = 'P0001', message = 'You can''t change your own role'; end if;
  update public.staff_members set role = p_role where profile_id = p_profile_id and removed_at is null;
  if not found then raise exception using errcode = 'P0001', message = 'Staff member not found'; end if;
end $$;

-- Removes access straight away (the account stays, with no staff powers).
create or replace function public.staff_remove(p_profile_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('super_admin');
  if p_profile_id = (select auth.uid()) then raise exception using errcode = 'P0001', message = 'You can''t remove yourself'; end if;
  update public.staff_members set removed_at = now() where profile_id = p_profile_id and removed_at is null;
  if not found then raise exception using errcode = 'P0001', message = 'Staff member not found'; end if;
end $$;

create or replace function public.staff_audit_log(p_table text default null, p_limit integer default 100, p_offset integer default 0)
returns table (happened_at timestamptz, actor text, action text, table_name text, row_id text, changed text[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('super_admin');
  return query
  select a.happened_at, coalesce(p.full_name, 'SQL editor / system'), a.action, a.table_name, a.row_id,
         array(select k from jsonb_object_keys(coalesce(a.new_data, a.old_data)) k
               where k not in ('updated_at', 'created_at') and (a.old_data -> k) is distinct from (a.new_data -> k) order by k)
  from private.audit_log a left join public.profiles p on p.id = a.actor_id
  where p_table is null or a.table_name = p_table
  order by a.happened_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.staff_access_log(p_limit integer default 100)
returns table (happened_at timestamptz, staff text, kind text, item text, reason text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_staff('super_admin');
  return query
  select l.happened_at, p.full_name, l.kind, coalesce(l.bucket || '/' || l.path, sp.full_name, l.subject_id::text), l.reason
  from private.staff_access_log l left join public.profiles p on p.id = l.staff_id left join public.profiles sp on sp.id = l.subject_id
  order by l.happened_at desc, l.id desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- -----------------------------------------------------------------------------
-- 11. Timestamps, audit and permissions
-- -----------------------------------------------------------------------------
drop trigger if exists touch_updated_at on public.concerns;
create trigger touch_updated_at before update on public.concerns for each row execute function private.touch_updated_at();
drop trigger if exists touch_updated_at on public.staff_members;
create trigger touch_updated_at before update on public.staff_members for each row execute function private.touch_updated_at();

drop trigger if exists audit on public.staff_members;
create trigger audit after insert or update or delete on public.staff_members for each row execute function private.audit_row('profile_id');
drop trigger if exists audit on public.account_suspensions;
create trigger audit after insert or update or delete on public.account_suspensions for each row execute function private.audit_row('id');
drop trigger if exists audit on public.concerns;
create trigger audit after insert or update or delete on public.concerns for each row execute function private.audit_row('id');
drop trigger if exists audit on public.suspension_appeals;
create trigger audit after insert or update or delete on public.suspension_appeals for each row execute function private.audit_row('id');
drop trigger if exists audit on public.reviews;
create trigger audit after update on public.reviews for each row execute function private.audit_row('id');

revoke all on function private.staff_role(), private.require_staff(text), private.is_suspended(uuid), private.business_suspended(uuid),
  private.actor_blocked(uuid), private.reporter_can_pause(uuid) from public, anon, authenticated;

do $grants$
declare f text;
begin
  foreach f in array array[
    'public.submit_concern(text, uuid, text, boolean, text[])', 'public.my_concern_targets()', 'public.my_who_came_requests()',
    'public.my_verified_team()', 'public.answer_who_came(uuid, uuid)', 'public.my_concerns()', 'public.my_concern_detail(uuid)', 'public.my_suspension()',
    'public.request_suspension_review(text)', 'public.staff_me()', 'public.staff_overview()', 'public.staff_concerns(text)',
    'public.staff_concern_detail(uuid)', 'public.staff_assign_concern(uuid)', 'public.staff_add_concern_note(uuid, text)',
    'public.staff_resolve_concern(uuid, text, text)', 'public.staff_suspend(uuid, uuid, text, timestamptz)',
    'public.staff_lift_suspension(uuid, text)', 'public.staff_suspensions()', 'public.staff_pending_verifications()',
    'public.staff_review_verification(uuid, text, boolean, text, date)', 'public.staff_expiring_credentials(integer)',
    'public.staff_open_document(text, text, text)', 'public.staff_reported_reviews()', 'public.staff_moderate_review(uuid, boolean, text)',
    'public.staff_disputes()', 'public.staff_search(text)', 'public.staff_person_detail(uuid, text)', 'public.staff_job_detail(uuid)',
    'public.staff_list()', 'public.staff_add(text, text)', 'public.staff_change_role(uuid, text)', 'public.staff_remove(uuid)',
    'public.staff_audit_log(text, integer, integer)', 'public.staff_access_log(integer)', 'public.admin_set_setting(text, integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $grants$;

commit;

-- Quick check: your staff accounts.
select p.email, s.role from public.staff_members s join public.profiles p on p.id = s.profile_id where s.removed_at is null;
