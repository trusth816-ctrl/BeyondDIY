-- =============================================================================
-- Beyond DIY - database update for Part 10 (managers and team)
-- Run AFTER schema-part-9.sql. Does not delete any data. Safe to run more than once.
--
-- Manager invites, requests and removal have been in the database since Part 0.1.
-- This part adds: choosing properties when inviting or approving, changing a
-- manager's properties, a manager leaving a landlord, and the team lists.
-- =============================================================================

begin;

-- Properties chosen at invite time, applied when the manager accepts.
alter table public.manager_links add column if not exists pending_property_ids uuid[] not null default '{}'
  check (cardinality(pending_property_ids) <= 500);

-- -----------------------------------------------------------------------------
-- Helper: every id is a live property of this organisation.
-- -----------------------------------------------------------------------------
create or replace function private.props_in_org(p_org uuid, p_ids uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(cardinality(p_ids), 0) = 0 or (
    select count(*) = cardinality(array(select distinct unnest(p_ids)))
    from public.properties p
    where p.id = any (p_ids) and p.organisation_id = p_org and p.deleted_at is null
  )
$$;

-- Replace a link's property assignments with exactly this list.
create or replace function private.apply_manager_properties(p_link uuid, p_org uuid, p_ids uuid[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.manager_property_assignments a
  where a.manager_link_id = p_link and not (a.property_id = any (coalesce(p_ids, '{}')));
  insert into public.manager_property_assignments (manager_link_id, property_id, created_by)
  select p_link, p.id, (select auth.uid())
  from public.properties p
  where p.id = any (coalesce(p_ids, '{}')) and p.organisation_id = p_org and p.deleted_at is null
  on conflict do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Invite a manager and choose their properties in one step.
-- -----------------------------------------------------------------------------
create or replace function public.invite_manager_with_properties(p_organisation_id uuid, p_email text, p_property_ids uuid[])
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_link uuid;
begin
  if not coalesce(private.is_org_lead(p_organisation_id), false) then
    raise exception 'Only the lead owner can add managers' using errcode = '42501';
  end if;
  if not private.props_in_org(p_organisation_id, p_property_ids) then
    raise exception 'Choose properties from your own list' using errcode = '22023';
  end if;
  if lower(trim(p_email)) = private.confirmed_email() then
    raise exception 'You can''t add yourself as a manager' using errcode = '22023';
  end if;
  v_link := public.invite_manager(p_organisation_id, p_email);
  update public.manager_links set pending_property_ids = coalesce(p_property_ids, '{}') where id = v_link;
  return v_link;
exception when unique_violation then
  raise exception 'This person is already invited or managing for you' using errcode = '23505';
end $$;

-- Accepting an invite also applies the properties chosen by the landlord.
-- (Same checks as Part 0.1; NULLs are handled strictly.)
create or replace function public.respond_to_manager_invite(p_link_id uuid, p_accept boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v_link public.manager_links%rowtype;
begin
  if private.current_account_type() is distinct from 'manager' then
    raise exception 'Only manager accounts can do this' using errcode = '42501';
  end if;
  select * into v_link from public.manager_links where id = p_link_id for update;
  if not found or v_link.status <> 'invited'
     or v_link.invited_email is distinct from private.confirmed_email()
     or (v_link.manager_profile_id is not null and v_link.manager_profile_id <> me) then
    raise exception 'Invite not found' using errcode = '42501';
  end if;
  update public.manager_links
  set manager_profile_id = me,
      status = case when p_accept then 'active' else 'declined' end::public.link_status,
      decided_at = now(), pending_property_ids = '{}'
  where id = p_link_id;
  if p_accept then
    perform private.apply_manager_properties(p_link_id, v_link.organisation_id, v_link.pending_property_ids);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Approve a manager's request and choose their properties.
-- -----------------------------------------------------------------------------
create or replace function public.approve_manager_request(p_link_id uuid, p_property_ids uuid[])
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.manager_links%rowtype;
begin
  select * into v_link from public.manager_links where id = p_link_id for update;
  if not found or v_link.status <> 'requested' or not coalesce(private.is_org_lead(v_link.organisation_id), false) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  if not private.props_in_org(v_link.organisation_id, p_property_ids) then
    raise exception 'Choose properties from your own list' using errcode = '22023';
  end if;
  update public.manager_links set status = 'active', decided_at = now() where id = p_link_id;
  perform private.apply_manager_properties(p_link_id, v_link.organisation_id, p_property_ids);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Change which properties an active manager looks after (owners only).
-- -----------------------------------------------------------------------------
create or replace function public.set_manager_properties(p_link_id uuid, p_property_ids uuid[])
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.manager_links%rowtype;
begin
  select * into v_link from public.manager_links where id = p_link_id for update;
  if not found or not coalesce(private.is_org_owner(v_link.organisation_id), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_link.status = 'invited' then
    if not private.props_in_org(v_link.organisation_id, p_property_ids) then
      raise exception 'Choose properties from your own list' using errcode = '22023';
    end if;
    update public.manager_links set pending_property_ids = coalesce(p_property_ids, '{}') where id = p_link_id;
    return;
  end if;
  if v_link.status <> 'active' then
    raise exception 'This manager is not active' using errcode = '23514';
  end if;
  if not private.props_in_org(v_link.organisation_id, p_property_ids) then
    raise exception 'Choose properties from your own list' using errcode = '22023';
  end if;
  perform private.apply_manager_properties(p_link_id, v_link.organisation_id, p_property_ids);
end $$;

-- -----------------------------------------------------------------------------
-- 4. A manager stops working for a landlord (or withdraws a request).
-- -----------------------------------------------------------------------------
create or replace function public.leave_landlord(p_link_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.manager_links%rowtype;
begin
  select * into v_link from public.manager_links where id = p_link_id for update;
  if not found or not coalesce(v_link.manager_profile_id = (select auth.uid()), false)
     or v_link.status not in ('active', 'requested') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.manager_links set status = 'ended', decided_at = now() where id = p_link_id;
  delete from public.manager_property_assignments where manager_link_id = p_link_id;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Team lists
-- -----------------------------------------------------------------------------
-- For owners: managers, invites and requests, with their properties and tenant counts.
create or replace function public.org_managers()
returns table (link_id uuid, organisation_id uuid, name text, email text, status public.link_status,
               initiated_by public.link_initiator, property_ids uuid[], tenants integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, l.organisation_id,
         coalesce(p.full_name, l.invited_email, 'Manager'),
         coalesce(l.invited_email, p.email),
         l.status, l.initiated_by,
         case when l.status = 'invited' then l.pending_property_ids
              else coalesce((select array_agg(a.property_id order by a.created_at) from public.manager_property_assignments a
                             where a.manager_link_id = l.id), '{}') end,
         (select count(*)::integer from public.tenancies t
          join public.manager_property_assignments a on a.property_id = t.property_id and a.manager_link_id = l.id
          where t.status = 'active'),
         l.created_at
  from public.manager_links l
  left join public.profiles p on p.id = l.manager_profile_id and p.deleted_at is null
  where l.status in ('invited', 'requested', 'active') and private.is_org_owner(l.organisation_id)
  order by case l.status when 'requested' then 0 when 'active' then 1 else 2 end, l.created_at
$$;

-- For managers: the landlords they work for (or have asked to), with property counts.
create or replace function public.manager_landlords()
returns table (link_id uuid, organisation_id uuid, landlord_name text, status public.link_status, properties integer)
language sql stable security definer set search_path = '' as $$
  select l.id, l.organisation_id, o.name, l.status,
         (select count(*)::integer from public.manager_property_assignments a
          join public.properties p on p.id = a.property_id and p.deleted_at is null
          where a.manager_link_id = l.id)
  from public.manager_links l
  join public.organisations o on o.id = l.organisation_id and o.deleted_at is null
  where l.manager_profile_id = (select auth.uid()) and l.status in ('requested', 'active')
  order by case l.status when 'active' then 0 else 1 end, o.name
$$;

-- The manager(s) looking after one property (for the property page).
create or replace function public.property_managers(p_property_id uuid)
returns table (link_id uuid, name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not coalesce(private.can_manage_property(p_property_id), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select l.id, coalesce(p.full_name, 'Manager')
    from public.manager_property_assignments a
    join public.manager_links l on l.id = a.manager_link_id and l.status = 'active'
    left join public.profiles p on p.id = l.manager_profile_id
    where a.property_id = p_property_id
    order by a.created_at;
end $$;

-- Permissions
revoke execute on function public.invite_manager_with_properties(uuid, text, uuid[]) from public, anon;
revoke execute on function public.approve_manager_request(uuid, uuid[]) from public, anon;
revoke execute on function public.set_manager_properties(uuid, uuid[]) from public, anon;
revoke execute on function public.leave_landlord(uuid) from public, anon;
revoke execute on function public.org_managers() from public, anon;
revoke execute on function public.manager_landlords() from public, anon;
revoke execute on function public.property_managers(uuid) from public, anon;
grant execute on function public.invite_manager_with_properties(uuid, text, uuid[]) to authenticated;
grant execute on function public.approve_manager_request(uuid, uuid[]) to authenticated;
grant execute on function public.set_manager_properties(uuid, uuid[]) to authenticated;
grant execute on function public.leave_landlord(uuid) to authenticated;
grant execute on function public.org_managers() to authenticated;
grant execute on function public.manager_landlords() to authenticated;
grant execute on function public.property_managers(uuid) to authenticated;

commit;
