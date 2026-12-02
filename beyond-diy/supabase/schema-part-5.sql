-- =============================================================================
-- Beyond DIY - database update for Part 5 (report a problem, approve or decline)
-- Run AFTER schema-part-4.sql. Does not delete any data. Safe to run more than once.
-- Reporting itself (report_issue, decide_issue, emergency rules) has been in the
-- database since Part 0.2. This part adds the protections the screens need.
-- =============================================================================

begin;

-- 1. A limit on how many reports one person can send in an hour, to stop spam
--    and accidental repeats. EMERGENCIES ARE NEVER LIMITED.
insert into public.app_settings (key, int_value, description) values
  ('max_reports_per_hour', 10, 'Non-emergency reports one person can send in an hour. Emergencies are never limited.')
on conflict (key) do nothing;

create or replace function private.limit_reports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_emergency or new.reported_by is null then
    return new;
  end if;
  if (select count(*) from public.issues i
      where i.reported_by = new.reported_by and not i.is_emergency
        and i.created_at > now() - interval '1 hour') >= private.setting('max_reports_per_hour') then
    raise exception 'You have sent a lot of reports in the last hour. Please wait a little before sending another. In an emergency, call 999.'
      using errcode = '53400';
  end if;
  return new;
end $$;

drop trigger if exists limit_reports on public.issues;
create trigger limit_reports before insert on public.issues
  for each row execute function private.limit_reports();

-- 2. Issue photos: the stored path must sit inside this issue's own folder,
--    at most 6 photos per report, and only while the report is still open.
-- Runs as the person adding the photo (not security definer), so the access
-- check sees who they really are and the reads below follow their own rules.
create or replace function private.check_issue_photo() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare v_status public.issue_status;
begin
  -- Refuse people without access first, so the other messages reveal nothing.
  if current_user in ('authenticated', 'anon') and not private.can_view_issue(new.issue_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if new.file_path !~ ('^' || new.issue_id::text || '/[A-Za-z0-9_-]{1,60}\.(jpg|png|heic)$') then
    raise exception 'Photos must be stored in the report''s own folder' using errcode = '22023';
  end if;
  select i.status into v_status from public.issues i where i.id = new.issue_id;
  if v_status not in ('awaiting_approval', 'approved') then
    raise exception 'Photos can only be added to open reports' using errcode = '23514';
  end if;
  if exists (select 1 from public.jobs j where j.issue_id = new.issue_id
             and j.status in ('closed', 'settled_by_dispute_rule', 'cancelled')) then
    raise exception 'This job is finished, so photos can no longer be added' using errcode = '23514';
  end if;
  if (select count(*) from public.issue_photos p where p.issue_id = new.issue_id) >= 6 then
    raise exception 'A report can have up to 6 photos' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists check_issue_photo on public.issue_photos;
create trigger check_issue_photo before insert on public.issue_photos
  for each row execute function private.check_issue_photo();

-- 3. The person who reported a problem (or the landlord side) can cancel it
--    while it is still waiting for approval. Approved jobs are not cancelled here.
create or replace function public.cancel_issue(p_issue_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_issue public.issues%rowtype;
begin
  select * into v_issue from public.issues where id = p_issue_id for update;
  if not found or not (v_issue.reported_by = (select auth.uid())
                       or private.can_manage_property(v_issue.property_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_issue.status <> 'awaiting_approval' then
    raise exception 'Only reports that are waiting for approval can be cancelled' using errcode = '23514';
  end if;
  update public.issues
  set status = 'cancelled', decided_by = (select auth.uid()), decided_at = now(), updated_at = now()
  where id = p_issue_id;
end $$;

revoke execute on function public.cancel_issue(uuid) from public, anon;
grant execute on function public.cancel_issue(uuid) to authenticated;

-- 4. Reading the reporter's name on a report. Landlords can already see current
--    tenants; this keeps the name on a report even after the tenancy has ended.
--    The landlord side and the reporter see the full name; a tradesperson on the
--    job sees the first name only. Nothing else about the person is returned.
create or replace function public.issue_reporter_name(p_issue_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_name text; v_property uuid; v_reporter uuid;
begin
  if not private.can_view_issue(p_issue_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select p.full_name, i.property_id, i.reported_by into v_name, v_property, v_reporter
  from public.issues i join public.profiles p on p.id = i.reported_by
  where i.id = p_issue_id and p.deleted_at is null;
  if v_reporter = (select auth.uid()) or private.can_manage_property(v_property) then
    return v_name;
  end if;
  return split_part(v_name, ' ', 1);
end $$;

revoke execute on function public.issue_reporter_name(uuid) from public, anon;
grant execute on function public.issue_reporter_name(uuid) to authenticated;

commit;
