-- =============================================================================
-- Beyond DIY - database update for Part 12e (6 December 2026)
--   1. Staff (admin and super admin) can see every verification document for a person,
--      at any time, not only while a check is waiting. Each look is logged with a reason.
--   2. Fixes opening private files from the dashboard (a Part 12 bug).
--   3. Real AI help assistant: a daily limit per person, and chat answers can be labelled "model".
-- Safe to run more than once. Runs in one go in the Supabase SQL Editor.
-- Needs Part 12 first.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. All documents for a person
-- -----------------------------------------------------------------------------
-- Allow a new kind of access-log entry: "documents" (looking at someone's document list).
alter table private.staff_access_log drop constraint if exists staff_access_log_kind_check;
alter table private.staff_access_log add constraint staff_access_log_kind_check check (kind in ('document', 'person', 'documents'));

-- Every verification step (any status) with its details and files, the business's credentials,
-- and the business's team (so staff can open a team member's documents too).
-- Admin and super admin only: support never sees ID or right-to-work details.
create or replace function public.staff_person_documents(p_profile_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_biz uuid;
begin
  perform private.require_staff('admin');
  if length(trim(coalesce(p_reason, ''))) not between 5 and 300 then
    raise exception using errcode = 'P0001', message = 'Write why you need to see the documents (at least 5 characters)';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_profile_id) then
    raise exception using errcode = 'P0001', message = 'Account not found';
  end if;
  insert into private.staff_access_log (staff_id, kind, subject_id, reason)
  values ((select auth.uid()), 'documents', p_profile_id, trim(p_reason));

  select b.id into v_biz from public.trade_businesses b where b.owner_profile_id = p_profile_id;

  select jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'account_type', p.account_type,
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object(
               'step', s.step, 'status', s.status, 'details', s.details, 'files', to_jsonb(s.files),
               'submitted_at', s.submitted_at, 'reviewed_at', s.reviewed_at, 'review_note', s.review_note)
             order by array_position(array['id_selfie', 'right_to_work', 'insurance', 'trade_registration',
                                           'criminal_record', 'reference', 'business', 'agreement'], s.step))
      from public.verification_steps s where s.profile_id = p.id), '[]'::jsonb),
    'business', case when v_biz is null then null else (
      select jsonb_build_object('id', b.id, 'trading_name', b.trading_name, 'status', b.verification_status,
                                'companies_house_number', b.companies_house_number, 'vat_number', b.vat_number)
      from public.trade_businesses b where b.id = v_biz) end,
    'credentials', coalesce((
      select jsonb_agg(jsonb_build_object('kind', c.kind, 'reference', c.reference, 'expires_on', c.expires_on,
                                          'status', c.status, 'file', c.file_path) order by c.kind)
      from public.business_credentials c where c.business_id = v_biz), '[]'::jsonb),
    'team', coalesce((
      select jsonb_agg(jsonb_build_object('profile_id', w.worker_profile_id, 'name', wp.full_name, 'status', w.status)
                       order by wp.full_name)
      from public.worker_links w join public.profiles wp on wp.id = w.worker_profile_id
      where w.business_id = v_biz and w.worker_profile_id is not null), '[]'::jsonb),
    'employer', (
      select jsonb_build_object('business_id', b.id, 'trading_name', b.trading_name, 'owner_profile_id', b.owner_profile_id)
      from public.worker_links w join public.trade_businesses b on b.id = w.business_id
      where w.worker_profile_id = p.id and w.status = 'active' limit 1))
  into v from public.profiles p where p.id = p_profile_id;
  return v;
end $$;

-- Fix from Part 12: the file-name check used a repeat count above Postgres's limit (255), so opening
-- ANY private file from the dashboard failed with "invalid repetition count". Same rules, written safely.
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
-- 2. Real AI help assistant
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, int_value, description) values
  ('assistant_daily_limit', 40, 'AI help questions each person can ask per day (0 turns the AI off; the fixed answers still work)')
on conflict (key) do nothing;

create table if not exists private.assistant_usage (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  day        date not null default (now() at time zone 'Europe/London')::date,
  questions  integer not null default 0 check (questions >= 0),
  primary key (profile_id, day)
);

-- Called by the "assistant" server function, as the signed-in person, before asking the AI.
-- Returns true and counts the question if they are under today's limit; false otherwise.
create or replace function public.assistant_take_quota() returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); v_limit integer := coalesce(private.setting('assistant_daily_limit'), 40); v_used integer;
begin
  if me is null then raise exception using errcode = '42501', message = 'Not allowed'; end if;
  if v_limit <= 0 then return false; end if;
  insert into private.assistant_usage as u (profile_id, day, questions)
  values (me, (now() at time zone 'Europe/London')::date, 1)
  on conflict (profile_id, day) do update set questions = u.questions + 1
    where u.questions < v_limit
  returning questions into v_used;
  return v_used is not null;
end $$;

-- Chat answers may now be labelled "model" (real AI) as well as "scripted". People still only
-- write their own chat history.
drop policy if exists chat_insert_own on public.assistant_messages;
create policy chat_insert_own on public.assistant_messages for insert to authenticated
  with check (profile_id = (select auth.uid()) and responder in ('scripted', 'model'));

-- Super admin can change the daily limit from the dashboard (0 to 500).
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
  if p_key = 'assistant_daily_limit' and p_value > 500 then raise exception using errcode = 'P0001', message = 'Between 0 and 500 questions a day'; end if;
  update public.app_settings set int_value = p_value where key = p_key;
  if not found then raise exception using errcode = 'P0001', message = 'Setting not found'; end if;
end $$;

-- -----------------------------------------------------------------------------
-- Permissions
-- -----------------------------------------------------------------------------
do $grants$
declare f text;
begin
  foreach f in array array['public.staff_person_documents(uuid, text)', 'public.staff_open_document(text, text, text)',
                           'public.assistant_take_quota()', 'public.admin_set_setting(text, integer)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $grants$;
