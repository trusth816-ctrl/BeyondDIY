-- =============================================================================
-- Beyond DIY - database update for Part 3 (add property, rooms, HMO details and documents)
-- Run AFTER schema-part-2.sql. Does not delete any data.
-- =============================================================================

begin;

-- 1. Number of bedrooms (design step 2)
alter table public.properties
  add column if not exists bedrooms smallint check (bedrooms is null or bedrooms between 0 and 50);
grant insert (bedrooms), update (bedrooms) on public.properties to authenticated;

-- 2. Extra HMO licence details (design step 4)
alter table public.property_hmo_details
  add column if not exists shared_kitchens  smallint check (shared_kitchens is null or shared_kitchens between 0 and 20),
  add column if not exists shared_bathrooms smallint check (shared_bathrooms is null or shared_bathrooms between 0 and 30),
  add column if not exists council_district text check (council_district is null or length(council_district) <= 60);

-- 3. One current certificate of each kind per property, and one landlord registration per landlord.
--    (Older copies can be kept by admin; the app keeps the current one.)
create unique index if not exists certificates_one_current_per_property
  on public.certificates (property_id, kind) where property_id is not null;
create unique index if not exists certificates_one_registration_per_org
  on public.certificates (organisation_id) where kind = 'landlord_registration';

-- 4. HMO documents the council asks for. Certificates already tracked elsewhere
--    (EICR, gas safety, fire alarm certificate, EPC, CO alarm expiry) are read from
--    the certificates and alarms tables, so they are never entered twice.
--    The list follows the founder's design (confirm against the NI HMO Unit's current list).
create type public.hmo_document_kind as enum (
  'emergency_lighting', 'portable_appliance_test', 'chimney_flue_declaration', 'fire_risk_assessment',
  'evacuation_plan', 'funding_letter', 'antisocial_behaviour_plan', 'proof_of_ownership'
);

create table public.hmo_documents (
  id             uuid primary key default gen_random_uuid(),
  property_id    uuid not null references public.properties (id) on delete cascade,
  kind           public.hmo_document_kind not null,
  not_applicable boolean not null default false,
  valid_until    date,
  file_path      text,
  updated_at     timestamptz not null default now(),
  unique (property_id, kind),
  check (not (not_applicable and file_path is not null))
);

create trigger touch_updated_at before update on public.hmo_documents
  for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.hmo_documents
  for each row execute function private.audit_row('id');

alter table public.hmo_documents enable row level security;
revoke all on public.hmo_documents from anon, authenticated;
grant select, delete on public.hmo_documents to authenticated;
grant insert (property_id, kind, not_applicable, valid_until, file_path) on public.hmo_documents to authenticated;
grant update (not_applicable, valid_until, file_path) on public.hmo_documents to authenticated;

create policy hmo_docs_read on public.hmo_documents for select to authenticated
  using (private.can_manage_property(property_id));
create policy hmo_docs_insert on public.hmo_documents for insert to authenticated
  with check (private.can_manage_property(property_id));
create policy hmo_docs_update on public.hmo_documents for update to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));
create policy hmo_docs_delete on public.hmo_documents for delete to authenticated
  using (private.can_manage_property(property_id));

-- 5. A stored file path must point inside this property's own folder, so a record
--    can never point at another landlord's file:
--      {organisation_id}/{property_id}/...   (property files)
--      {organisation_id}/...                 (landlord registration)
create function private.check_file_path() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_prop uuid := new.property_id;
begin
  if new.file_path is null then return new; end if;
  if new.file_path ~ '(\.\.|//|^/)' then
    raise exception 'Invalid file path' using errcode = '22023';
  end if;
  if v_prop is null then
    v_org := new.organisation_id;
    if new.file_path not like v_org::text || '/%' then
      raise exception 'File is not in this landlord''s folder' using errcode = '42501';
    end if;
  else
    select p.organisation_id into v_org from public.properties p where p.id = v_prop;
    if new.file_path not like v_org::text || '/' || v_prop::text || '/%' then
      raise exception 'File is not in this property''s folder' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger check_file_path before insert or update on public.certificates
  for each row execute function private.check_file_path();
create trigger check_file_path before insert or update on public.hmo_documents
  for each row execute function private.check_file_path();

-- 6. The lead owner may set the owner type (individual or company) - already granted in
--    Part 0.1 (organisations: update (name, owner_type) for the lead owner).

-- 7. FIX: reading a property you have just created.
--    The old rule looked the property up by id, which can't see a row created in
--    the same request, so "create and return the new property" was refused.
--    The new rule checks the property's own organisation column directly.
drop policy if exists properties_read on public.properties;
create policy properties_read on public.properties for select to authenticated
  using (deleted_at is null and (
    private.is_org_owner(organisation_id)
    or private.is_assigned_manager(id)
    or private.is_assigned_team_member(id)
    or private.is_current_tenant_of_property(id)
  ));

drop policy if exists properties_update_managers on public.properties;
create policy properties_update_managers on public.properties for update to authenticated
  using (deleted_at is null and (private.is_org_owner(organisation_id) or private.is_assigned_manager(id) or private.is_assigned_team_member(id)))
  with check (private.is_org_owner(organisation_id) or private.is_assigned_manager(id) or private.is_assigned_team_member(id));

commit;
