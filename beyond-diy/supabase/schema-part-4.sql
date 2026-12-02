-- =============================================================================
-- Beyond DIY - database update for Part 4 (tenant invites, tenant profile, pets rule)
-- Run AFTER schema-part-3.sql. Does not delete any data. Safe to run more than once.
-- =============================================================================

begin;

-- 1. When a tenancy ends (tenant removed, or an invite is cancelled), any unused
--    invite code for it stops working straight away.
create or replace function private.revoke_invites_on_end() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'ended' and old.status is distinct from 'ended' then
    update public.tenant_invites
    set revoked_at = now()
    where tenancy_id = new.id and used_at is null and revoked_at is null;
    if new.end_date is null then
      new.end_date := greatest(current_date, new.start_date);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists revoke_invites_on_end on public.tenancies;
create trigger revoke_invites_on_end before update on public.tenancies
  for each row execute function private.revoke_invites_on_end();

-- 2. Safe-access notes are for practical access needs only (design: "Keep it brief
--    and practical. Don't record a diagnosis."). Limit them to 500 characters.
alter table public.tenancy_safe_access_notes drop constraint if exists tenancy_safe_access_notes_notes_check;
alter table public.tenancy_safe_access_notes
  add constraint tenancy_safe_access_notes_notes_check check (length(notes) between 1 and 500);

-- 3. Pets rule, shown to the landlord: tenancies where the tenant recorded a pet
--    but the property no longer allows pets (e.g. the landlord changed the rule).
create or replace function public.pets_rule_conflicts(p_property_id uuid)
returns table (tenancy_id uuid, pet_details text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.can_manage_property(p_property_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select t.id, tp.pet_details
    from public.tenancies t
    join public.tenant_preferences tp on tp.tenancy_id = t.id
    join public.properties p on p.id = t.property_id
    where t.property_id = p_property_id and t.status <> 'ended' and tp.has_pets and not p.pets_allowed;
end $$;

revoke execute on function public.pets_rule_conflicts(uuid) from public, anon;
grant execute on function public.pets_rule_conflicts(uuid) to authenticated;

commit;
