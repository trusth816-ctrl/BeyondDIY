-- =============================================================================
-- Beyond DIY - database schema, Part 0.1 (foundation)
-- Target: Supabase (PostgreSQL 15+), London region.
--
-- Run order on a fresh project:  reset.sql (optional) -> schema.sql -> seed.sql -> tests.sql
--
-- Security model (read this before changing anything):
--   1. Every table in "public" has Row Level Security (RLS) enabled. A table
--      with RLS and no matching policy returns nothing.
--   2. The API roles (anon, authenticated) get NO default privileges. Each
--      table grants only the exact columns a user may read or write.
--   3. Sensitive actions (invites, manager links, worker links, Beyond DIY
--      management) go through functions that check every rule. They can't be
--      done by writing to a table directly.
--   4. Helper functions live in the "private" schema, which the API doesn't
--      expose. They're SECURITY DEFINER with an empty search_path so they
--      can't be hijacked.
--   5. There is no in-app admin. Admin work is done in the Supabase SQL
--      editor, which runs as the database owner.
--   6. Money is stored in whole pence (integer). Percentages in basis points
--      (800 = 8.00%).
-- =============================================================================

begin;

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- 0. Lock down default privileges BEFORE creating anything.
--    Supabase normally grants anon/authenticated full access to new tables.
-- -----------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
-- RLS policies call helpers in "private", so signed-in users may USE the
-- schema (not see its tables). The API never exposes this schema.
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Types
-- -----------------------------------------------------------------------------
create type public.account_type as enum (
  'owner', 'manager', 'tenant', 'homeowner', 'tradesperson', 'worker', 'team_member', 'admin'
);
create type public.organisation_kind   as enum ('landlord', 'homeowner');
create type public.owner_type          as enum ('individual', 'company', 'trust', 'other');
create type public.property_type       as enum ('house', 'flat', 'bungalow', 'maisonette', 'other');
create type public.letting_mode        as enum ('whole_property', 'by_room');
create type public.property_use        as enum ('residential', 'commercial', 'mixed');
create type public.heating_fuel        as enum ('oil', 'mains_gas', 'lpg', 'electric', 'heat_pump', 'solid_fuel', 'other', 'none');
create type public.alarm_kind          as enum ('smoke', 'heat', 'carbon_monoxide');
create type public.alarm_power         as enum ('mains_with_backup', 'sealed_battery', 'replaceable_battery', 'other');
create type public.certificate_kind    as enum (
  'gas_safety_record', 'eicr', 'landlord_registration', 'hmo_licence', 'epc', 'fire_alarm_certificate', 'other'
);
create type public.tenancy_status      as enum ('awaiting_tenant', 'active', 'ended');
create type public.link_status         as enum ('invited', 'requested', 'active', 'declined', 'revoked', 'ended');
create type public.link_initiator      as enum ('landlord', 'manager');
create type public.business_type       as enum ('sole_trader', 'limited_company', 'partnership');
create type public.worker_added_via    as enum ('company_upload', 'tradesperson_invite');
create type public.verification_status as enum ('pending', 'in_review', 'verified', 'rejected', 'expired', 'suspended');
create type public.rtw_method          as enum ('home_office_online_check', 'digital_identity_service', 'manual_document_check', 'other');
create type public.rtw_result          as enum ('pass', 'fail');
create type public.plan_audience       as enum ('landlord', 'homeowner');
create type public.billing_period      as enum ('monthly', 'three_months', 'six_months', 'annual');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'cancelled');

-- -----------------------------------------------------------------------------
-- 2. Private tables (never reachable through the API)
-- -----------------------------------------------------------------------------

-- Append-only record of sensitive changes. Admin reads it with SQL.
create table private.audit_log (
  id          bigint generated always as identity primary key,
  happened_at timestamptz not null default now(),
  actor_id    uuid,                -- auth.uid() of the user, null when done in the SQL editor
  action      text not null,       -- INSERT / UPDATE / DELETE or a named action
  table_name  text not null,
  row_id      text,
  old_data    jsonb,
  new_data    jsonb
);

-- Server-side secret mixed into invite-code hashes ("pepper").
create table private.app_secrets (
  name  text primary key,
  value bytea not null
);
insert into private.app_secrets (name, value)
values ('invite_pepper', extensions.gen_random_bytes(32))
on conflict (name) do nothing;

-- Failed invite-code attempts, for rate limiting.
create table private.invite_attempts (
  id           bigint generated always as identity primary key,
  profile_id   uuid not null,
  attempted_at timestamptz not null default now(),
  succeeded    boolean not null
);
create index invite_attempts_profile_time on private.invite_attempts (profile_id, attempted_at desc);

-- -----------------------------------------------------------------------------
-- 3. Accounts and organisations
-- -----------------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  account_type    public.account_type not null,
  full_name       text not null check (length(trim(full_name)) between 1 and 120),
  email           text not null check (email = lower(email)),
  phone           text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  avatar_path     text,
  wants_hmo_tools boolean not null default false,   -- optional card at owner sign-up
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
comment on column public.profiles.wants_hmo_tools is 'Owner chose "I let rooms to separate people". Never required.';

create table public.organisations (
  id         uuid primary key default gen_random_uuid(),
  kind       public.organisation_kind not null,
  name       text not null check (length(trim(name)) between 1 and 120),
  owner_type public.owner_type not null default 'individual',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Joint owners are allowed (like the NI Landlord Registration joint owner
-- group). Exactly one lead owner handles billing.
create table public.organisation_members (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  is_lead         boolean not null default false,
  created_at      timestamptz not null default now(),
  primary key (organisation_id, profile_id)
);
create unique index organisation_one_lead on public.organisation_members (organisation_id) where is_lead;
create index organisation_members_profile on public.organisation_members (profile_id);

-- -----------------------------------------------------------------------------
-- 4. Properties, rooms and safety data
-- -----------------------------------------------------------------------------
create table public.properties (
  id                         uuid primary key default gen_random_uuid(),
  organisation_id            uuid not null references public.organisations (id),
  nickname                   text check (nickname is null or length(nickname) <= 80),
  address_line1              text not null check (length(trim(address_line1)) between 1 and 120),
  address_line2              text check (address_line2 is null or length(address_line2) <= 120),
  town                       text not null default 'Belfast' check (length(trim(town)) between 1 and 80),
  postcode                   text not null check (postcode ~ '^BT[0-9]{1,2} ?[0-9][A-Z]{2}$'),
  property_type              public.property_type not null,
  letting_mode               public.letting_mode not null default 'whole_property',
  property_use               public.property_use not null default 'residential',
  -- Heating: oil is the most common main heating in NI.
  heating_fuel               public.heating_fuel not null,
  has_gas_supply             boolean not null default false,
  has_solid_fuel_appliance   boolean not null default false,
  oil_tank_location          text,
  oil_tank_bunded            boolean,
  oil_tank_last_serviced_on  date,
  stopcock_location          text,
  fuse_board_location        text,
  out_of_hours_contact_name  text,
  out_of_hours_contact_phone text check (out_of_hours_contact_phone is null or out_of_hours_contact_phone ~ '^\+?[0-9 ]{7,20}$'),
  pets_allowed               boolean not null default false,
  pets_conditions            text,
  declared_hmo               boolean not null default false,   -- landlord says it is licensed as an HMO
  managed_by_beyond_diy      boolean not null default false,   -- only changed by a checked function
  latitude                   numeric(9,6) check (latitude  between 54.0 and 55.4),   -- NI bounds
  longitude                  numeric(9,6) check (longitude between -8.3 and -5.4),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  deleted_at                 timestamptz
);
create index properties_org on public.properties (organisation_id) where deleted_at is null;

-- General access notes (key safe, parking). Owners and assigned managers only.
create table public.property_access_notes (
  property_id uuid primary key references public.properties (id) on delete cascade,
  notes       text not null check (length(notes) <= 2000),
  updated_at  timestamptz not null default now()
);

create table public.rooms (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 60),
  floor_label text check (floor_label is null or length(floor_label) <= 30),
  size_sqm    numeric(6,2) check (size_sqm is null or size_sqm > 0),
  is_ensuite  boolean not null default false,
  notes       text check (notes is null or length(notes) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (property_id, name),
  unique (id, property_id)          -- lets tenancies prove a room belongs to their property
);

-- One row per alarm. NI regs: smoke and heat alarms interlinked; CO may stand alone.
create table public.property_alarms (
  id             uuid primary key default gen_random_uuid(),
  property_id    uuid not null references public.properties (id) on delete cascade,
  room_id        uuid,
  kind           public.alarm_kind not null,
  location_label text not null check (length(trim(location_label)) between 1 and 80),
  power          public.alarm_power not null,
  interlinked    boolean not null default false,
  installed_on   date,
  expires_on     date,
  last_tested_on date,
  notes          text check (notes is null or length(notes) <= 500),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (room_id, property_id) references public.rooms (id, property_id),
  check (expires_on is null or installed_on is null or expires_on > installed_on)
);
create index property_alarms_property on public.property_alarms (property_id);

-- Separate section: a fire detection and alarm system (grades A to D).
create table public.property_fire_systems (
  property_id             uuid primary key references public.properties (id) on delete cascade,
  grade                   char(1) not null check (grade in ('A', 'B', 'C', 'D')),
  category                text check (category is null or category ~ '^(LD[1-3]|PD[1-2]|L[1-5]|P[1-2]|M)$'),
  certificate_expires_on  date,          -- a certificate is expected for grades A to C (confirm)
  notes                   text check (notes is null or length(notes) <= 500),
  updated_at              timestamptz not null default now()
);

-- Compliance certificates with expiry dates (gas 12 months, EICR 5 years,
-- landlord registration 3 years, HMO licence, EPC).
create table public.certificates (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  property_id     uuid references public.properties (id) on delete cascade,
  kind            public.certificate_kind not null,
  reference       text check (reference is null or length(reference) <= 80),
  issued_on       date,
  expires_on      date,
  issued_by_name  text check (issued_by_name is null or length(issued_by_name) <= 120),
  file_path       text,                -- path in the private "property-documents" bucket
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (expires_on is null or issued_on is null or expires_on >= issued_on),
  -- Landlord registration belongs to the landlord; every other kind to a property.
  check ((kind = 'landlord_registration') = (property_id is null))
);
create index certificates_org on public.certificates (organisation_id);
create index certificates_property on public.certificates (property_id);

create table public.property_hmo_details (
  property_id         uuid primary key references public.properties (id) on delete cascade,
  licence_number      text check (licence_number is null or length(licence_number) <= 60),
  licence_expires_on  date,
  licence_holders     text check (licence_holders is null or length(licence_holders) <= 300),
  managing_agent_name text check (managing_agent_name is null or length(managing_agent_name) <= 120),
  max_occupants       integer check (max_occupants is null or max_occupants between 3 and 100),
  planning_reference  text check (planning_reference is null or length(planning_reference) <= 60),
  shared_facilities   text check (shared_facilities is null or length(shared_facilities) <= 500),
  updated_at          timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 5. Tenancies and tenant invites
-- -----------------------------------------------------------------------------
create table public.tenancies (
  id                uuid primary key default gen_random_uuid(),
  property_id       uuid not null references public.properties (id),
  room_id           uuid,               -- null = whole property
  tenant_profile_id uuid references public.profiles (id) on delete set null,   -- set only when the tenant redeems an invite
  household_label   text not null check (length(trim(household_label)) between 1 and 60),
  occupants         integer not null default 1 check (occupants between 1 and 20),
  start_date        date not null,
  end_date          date,
  status            public.tenancy_status not null default 'awaiting_tenant',
  created_by        uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (room_id, property_id) references public.rooms (id, property_id),
  check (end_date is null or end_date >= start_date)
);
create index tenancies_property on public.tenancies (property_id);
create index tenancies_tenant on public.tenancies (tenant_profile_id);
-- A room can only have one current tenancy.
create unique index tenancies_one_current_per_room on public.tenancies (room_id)
  where room_id is not null and status <> 'ended';

-- Private safe-access notes, written by the landlord. Never shown to the tenant
-- through the API; owners and assigned managers only.
create table public.tenancy_safe_access_notes (
  tenancy_id uuid primary key references public.tenancies (id) on delete cascade,
  notes      text not null check (length(notes) <= 2000),
  updated_at timestamptz not null default now()
);

-- What the TENANT controls: best visit times, pets (if allowed) and consents.
create table public.tenant_preferences (
  tenancy_id              uuid primary key references public.tenancies (id) on delete cascade,
  best_visit_times        text check (best_visit_times is null or length(best_visit_times) <= 300),
  has_pets                boolean not null default false,
  pet_details             text check (pet_details is null or length(pet_details) <= 300),
  consent_contact         boolean not null default false,
  privacy_notice_version  text,
  consented_at            timestamptz,
  updated_at              timestamptz not null default now()
);

-- Invite codes: 8 characters, single use, 7-day expiry. Only a peppered hash is stored.
create table public.tenant_invites (
  id          uuid primary key default gen_random_uuid(),
  tenancy_id  uuid not null references public.tenancies (id) on delete cascade,
  code_hash   bytea not null unique,
  expires_at  timestamptz not null default now() + interval '7 days',
  used_at     timestamptz,
  used_by     uuid references public.profiles (id) on delete set null,
  revoked_at  timestamptz,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index tenant_invites_tenancy on public.tenant_invites (tenancy_id);

-- -----------------------------------------------------------------------------
-- 6. Managers (one manager, several landlords)
-- -----------------------------------------------------------------------------
create table public.manager_links (
  id                 uuid primary key default gen_random_uuid(),
  organisation_id    uuid not null references public.organisations (id) on delete cascade,
  manager_profile_id uuid references public.profiles (id) on delete cascade,   -- null until an emailed invite is accepted
  invited_email      text check (invited_email is null or invited_email = lower(invited_email)),
  initiated_by       public.link_initiator not null,
  status             public.link_status not null,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  decided_at         timestamptz,
  check (manager_profile_id is not null or invited_email is not null)
);
create unique index manager_links_one_open_per_manager on public.manager_links (organisation_id, manager_profile_id)
  where status in ('invited', 'requested', 'active') and manager_profile_id is not null;
create unique index manager_links_one_open_per_email on public.manager_links (organisation_id, invited_email)
  where status in ('invited', 'requested', 'active') and invited_email is not null;
create index manager_links_manager on public.manager_links (manager_profile_id);

create table public.manager_property_assignments (
  manager_link_id uuid not null references public.manager_links (id) on delete cascade,
  property_id     uuid not null references public.properties (id) on delete cascade,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  primary key (manager_link_id, property_id)
);
create index manager_assignments_property on public.manager_property_assignments (property_id);

-- -----------------------------------------------------------------------------
-- 7. Tradespeople, workers and verification
-- -----------------------------------------------------------------------------
create table public.trade_businesses (
  id                     uuid primary key default gen_random_uuid(),
  owner_profile_id       uuid not null unique references public.profiles (id) on delete cascade,
  business_type          public.business_type not null,
  trading_name           text not null check (length(trim(trading_name)) between 1 and 120),
  companies_house_number text check (companies_house_number is null or companies_house_number ~ '^(NI|SC|OC|NC)?[0-9]{6,8}$'),
  vat_number             text check (vat_number is null or vat_number ~ '^(GB|XI)?[0-9]{9}([0-9]{3})?$'),
  verification_status    public.verification_status not null default 'pending',   -- admin only
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table public.worker_links (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.trade_businesses (id) on delete cascade,
  worker_profile_id uuid references public.profiles (id) on delete set null,
  invited_email     text not null check (invited_email = lower(invited_email)),
  added_via         public.worker_added_via not null,
  status            public.link_status not null default 'invited',
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  decided_at        timestamptz
);
-- Decision: one active employer per worker for the MVP.
create unique index worker_one_active_employer on public.worker_links (worker_profile_id) where status = 'active';
create unique index worker_one_open_invite on public.worker_links (business_id, invited_email)
  where status in ('invited', 'active');

-- Verification state per account. Only admin (SQL editor) can change it.
create table public.account_verifications (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  status      public.verification_status not null default 'pending',
  notes       text,
  reviewed_at timestamptz,
  updated_at  timestamptz not null default now()
);

-- Right-to-work checks (likely a legal duty for online matching services from
-- 1 Oct 2026 - confirm). Outcome and dates only; evidence in private storage.
create table public.right_to_work_checks (
  id                 uuid primary key default gen_random_uuid(),
  subject_profile_id uuid not null references public.profiles (id) on delete cascade,
  method             public.rtw_method not null,
  checked_on         date not null,
  result             public.rtw_result not null,
  follow_up_on       date,          -- set when permission to work is time-limited
  check_reference    text check (check_reference is null or length(check_reference) <= 60),
  evidence_path      text,          -- path in the private "verification-evidence" bucket
  checked_by_name    text not null,
  created_at         timestamptz not null default now(),
  check (follow_up_on is null or follow_up_on > checked_on)
);
create index rtw_subject on public.right_to_work_checks (subject_profile_id);

-- -----------------------------------------------------------------------------
-- 8. Plans, prices and subscriptions
-- -----------------------------------------------------------------------------
create table public.plans (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[a-z0-9_]{2,40}$'),
  name           text not null,
  audience       public.plan_audience not null,
  commission_bps integer check (commission_bps is null or commission_bps between 0 and 2000),  -- null = to be decided
  property_min   integer check (property_min is null or property_min >= 0),   -- bands to be decided (Part 11)
  property_max   integer check (property_max is null or property_max >= 1),
  is_bespoke     boolean not null default false,
  is_active      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (property_max is null or property_min is null or property_max >= property_min)
);

create table public.plan_prices (
  plan_id        uuid not null references public.plans (id) on delete cascade,
  billing_period public.billing_period not null,
  price_pence    integer check (price_pence is null or price_pence >= 0),   -- null = TBC, admin adds later
  updated_at     timestamptz not null default now(),
  primary key (plan_id, billing_period)
);

create table public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  organisation_id          uuid not null references public.organisations (id) on delete cascade,
  plan_id                  uuid not null references public.plans (id),
  billing_period           public.billing_period not null,
  status                   public.subscription_status not null,
  commission_bps_snapshot  integer check (commission_bps_snapshot is null or commission_bps_snapshot between 0 and 2000),
  started_at               timestamptz not null default now(),
  current_period_end       timestamptz,
  renewal_reminder_sent_at timestamptz,    -- DMCC subscription rules from Jan 2027 (confirm)
  cancel_requested_at      timestamptz,
  cancelled_at             timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create unique index subscriptions_one_live_per_org on public.subscriptions (organisation_id)
  where status in ('trialing', 'active', 'past_due');

-- -----------------------------------------------------------------------------
-- 9. Feature flags and Beyond DIY management
-- -----------------------------------------------------------------------------
create table public.feature_flags (
  key         text primary key check (key ~ '^[a-z0-9_]{2,60}$'),
  enabled     boolean not null default false,
  description text not null,
  updated_at  timestamptz not null default now()
);
insert into public.feature_flags (key, enabled, description) values
  ('beyond_diy_managed', false, 'Landlords may choose "Beyond DIY manages this" for a property.'),
  ('hmo_tools',          true,  'Optional HMO tools for landlords who let rooms.');

create table public.beyond_diy_management (
  property_id               uuid primary key references public.properties (id) on delete cascade,
  team_member_profile_id    uuid references public.profiles (id) on delete set null,   -- assigned by admin
  conflict_acknowledged_at  timestamptz not null,   -- landlord saw the commission conflict of interest
  hmo_agent_acknowledged_at timestamptz,            -- HMO only: agent must be named on licence + fit and proper (confirm)
  enabled_by                uuid references public.profiles (id) on delete set null,
  enabled_at                timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 10. Helper functions (private schema)
-- -----------------------------------------------------------------------------
create function private.try_uuid(value text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return value::uuid;
exception when others then
  return null;
end $$;

create function private.current_account_type() returns public.account_type
language sql stable security definer set search_path = '' as $$
  select p.account_type from public.profiles p
  where p.id = (select auth.uid()) and p.deleted_at is null
$$;

create function private.is_org_owner(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organisation_members m
    where m.organisation_id = org and m.profile_id = (select auth.uid())
  )
$$;

create function private.is_org_lead(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organisation_members m
    where m.organisation_id = org and m.profile_id = (select auth.uid()) and m.is_lead
  )
$$;

create function private.has_active_manager_link(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.manager_links l
    where l.organisation_id = org and l.manager_profile_id = (select auth.uid()) and l.status = 'active'
  )
$$;

create function private.is_assigned_manager(prop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.manager_property_assignments a
    join public.manager_links l on l.id = a.manager_link_id
    join public.properties p on p.id = a.property_id
    where a.property_id = prop
      and l.manager_profile_id = (select auth.uid())
      and l.status = 'active'
      and l.organisation_id = p.organisation_id
  )
$$;

create function private.is_assigned_team_member(prop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.beyond_diy_management b
    join public.properties p on p.id = b.property_id
    join public.feature_flags f on f.key = 'beyond_diy_managed'
    where b.property_id = prop
      and b.team_member_profile_id = (select auth.uid())
      and p.managed_by_beyond_diy
      and f.enabled
  )
$$;

create function private.property_org(prop uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.organisation_id from public.properties p where p.id = prop
$$;

-- Owner of the property's organisation.
create function private.owns_property(prop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_org_owner(private.property_org(prop))
$$;

-- Owner, assigned manager, or assigned Beyond DIY team member.
create function private.can_manage_property(prop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.owns_property(prop)
      or private.is_assigned_manager(prop)
      or private.is_assigned_team_member(prop)
$$;

create function private.is_current_tenant_of_property(prop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenancies t
    where t.property_id = prop and t.tenant_profile_id = (select auth.uid()) and t.status = 'active'
  )
$$;

create function private.is_tenant_of_tenancy(ten uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenancies t
    where t.id = ten and t.tenant_profile_id = (select auth.uid()) and t.status = 'active'
  )
$$;

create function private.tenancy_property(ten uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select t.property_id from public.tenancies t where t.id = ten
$$;

create function private.owns_business(biz uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trade_businesses b
    where b.id = biz and b.owner_profile_id = (select auth.uid())
  )
$$;

create function private.is_active_worker_of(biz uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.worker_links w
    where w.business_id = biz and w.worker_profile_id = (select auth.uid()) and w.status = 'active'
  )
$$;

-- The signed-in user's email, but only if they have confirmed it.
create function private.confirmed_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

create function private.hash_invite_code(code text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.digest(
    (select s.value from private.app_secrets s where s.name = 'invite_pepper') || convert_to(upper(trim(code)), 'UTF8'),
    'sha256'
  )
$$;

-- Can the signed-in user see another person's basic profile? Only when they
-- are connected: landlord <-> tenant/manager, manager <-> landlord, business <-> worker.
create function private.can_see_profile(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target = (select auth.uid())
  -- tenants of properties I manage
  or exists (select 1 from public.tenancies t
             where t.tenant_profile_id = target and t.status <> 'ended'
               and private.can_manage_property(t.property_id))
  -- managers linked to my organisation
  or exists (select 1 from public.manager_links l
             where l.manager_profile_id = target and l.status in ('requested', 'active')
               and private.is_org_owner(l.organisation_id))
  -- owners of organisations I actively manage for
  or exists (select 1 from public.organisation_members m
             where m.profile_id = target and private.has_active_manager_link(m.organisation_id))
  -- my landlord (owners of the property I rent)
  or exists (select 1 from public.organisation_members m
             join public.properties p on p.organisation_id = m.organisation_id
             where m.profile_id = target and private.is_current_tenant_of_property(p.id))
  -- workers of my business / the owner of the business I work for
  or exists (select 1 from public.worker_links w
             where w.worker_profile_id = target and w.status = 'active' and private.owns_business(w.business_id))
  or exists (select 1 from public.trade_businesses b
             where b.owner_profile_id = target and private.is_active_worker_of(b.id))
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;
-- These two are only for use inside other functions, never from a policy.
revoke execute on function private.hash_invite_code(text) from authenticated;
revoke execute on function private.confirmed_email()      from authenticated;

-- -----------------------------------------------------------------------------
-- 11. Triggers: timestamps, audit, sign-up, integrity guards
-- -----------------------------------------------------------------------------
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'organisations', 'properties', 'property_access_notes', 'rooms', 'property_alarms',
    'property_fire_systems', 'certificates', 'property_hmo_details', 'tenancies',
    'tenancy_safe_access_notes', 'tenant_preferences', 'trade_businesses', 'account_verifications',
    'plans', 'plan_prices', 'subscriptions', 'feature_flags'
  ] loop
    execute format('create trigger touch_updated_at before update on public.%I
                    for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- Audit trigger. Never stores invite code hashes.
create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_json jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'code_hash' end;
  new_json jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'code_hash' end;
begin
  insert into private.audit_log (actor_id, action, table_name, row_id, old_data, new_data)
  values (
    (select auth.uid()), tg_op, tg_table_name,
    coalesce(new_json, old_json) ->> coalesce(tg_argv[0], 'id'),
    old_json, new_json
  );
  return coalesce(new, old);
end $$;

do $$
declare t text; k text;
begin
  for t, k in select * from (values
    ('profiles', 'id'), ('organisation_members', 'profile_id'), ('manager_links', 'id'),
    ('manager_property_assignments', 'property_id'), ('tenancies', 'id'), ('tenant_invites', 'id'),
    ('trade_businesses', 'id'), ('worker_links', 'id'), ('account_verifications', 'profile_id'),
    ('right_to_work_checks', 'id'), ('plans', 'id'), ('plan_prices', 'plan_id'),
    ('subscriptions', 'id'), ('feature_flags', 'key'), ('beyond_diy_management', 'property_id'),
    ('properties', 'id')
  ) as v(t, k) loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function private.audit_row(%L)', t, k);
  end loop;
end $$;

-- The audit log can be added to, never changed.
create function private.block_audit_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit log is append-only';
end $$;
create trigger audit_log_append_only before update or delete on private.audit_log
  for each row execute function private.block_audit_changes();

-- Sign-up: create the profile (and organisation for owners/homeowners).
-- The account type comes from sign-up metadata but can only be one of the
-- self-service types. team_member and admin are set by admin in SQL.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  requested text := coalesce(new.raw_user_meta_data ->> 'account_type', '');
  chosen    public.account_type;
  name      text := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)), 120);
  org_id    uuid;
begin
  if requested not in ('owner', 'manager', 'tenant', 'homeowner', 'tradesperson', 'worker') then
    raise exception 'Invalid account type at sign-up' using errcode = '22023';
  end if;
  chosen := requested::public.account_type;

  insert into public.profiles (id, account_type, full_name, email, wants_hmo_tools)
  values (
    new.id, chosen, name, lower(new.email),
    chosen = 'owner' and coalesce(new.raw_user_meta_data ->> 'wants_hmo_tools', '') = 'true'
  );

  if chosen in ('owner', 'homeowner') then
    insert into public.organisations (kind, name, created_by)
    values (
      case when chosen = 'owner' then 'landlord' else 'homeowner' end::public.organisation_kind,
      case when chosen = 'owner' then name || '''s properties' else name || '''s home' end,
      new.id
    )
    returning id into org_id;
    insert into public.organisation_members (organisation_id, profile_id, is_lead) values (org_id, new.id, true);
  end if;

  if chosen in ('tradesperson', 'worker') then
    insert into public.account_verifications (profile_id) values (new.id);
  end if;

  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Nobody can change their own account type or email through the API
-- (column grants already prevent it; this is a second lock).
create function private.guard_profile_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.account_type is distinct from old.account_type
          or new.email is distinct from old.email
          or new.id <> old.id
          or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'Not allowed to change this field' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_profile_update before update on public.profiles
  for each row execute function private.guard_profile_update();

-- Tenancies: the tenant link and status are controlled by functions.
create function private.guard_tenancy_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Checked functions run as the database owner and may change anything.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.tenant_profile_id is distinct from old.tenant_profile_id
     or new.property_id <> old.property_id
     or new.created_by is distinct from old.created_by then
    raise exception 'Not allowed to change this field' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and new.status <> 'ended' then
    raise exception 'A tenancy can only be ended here' using errcode = '42501';
  end if;
  if old.status = 'ended' and new.status <> 'ended' then
    raise exception 'An ended tenancy cannot be reopened' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_tenancy_update before update on public.tenancies
  for each row execute function private.guard_tenancy_update();

-- New tenancies always start awaiting the tenant, with no tenant linked.
create function private.guard_tenancy_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.tenant_profile_id := null;
    new.status := 'awaiting_tenant';
    new.created_by := (select auth.uid());
  end if;
  return new;
end $$;
create trigger guard_tenancy_insert before insert on public.tenancies
  for each row execute function private.guard_tenancy_insert();

-- Pets can only be declared if the property allows pets.
create function private.check_pets_allowed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.has_pets and not exists (
    select 1 from public.tenancies t join public.properties p on p.id = t.property_id
    where t.id = new.tenancy_id and p.pets_allowed
  ) then
    raise exception 'Pets are not allowed at this property' using errcode = '23514';
  end if;
  if not new.has_pets then
    new.pet_details := null;
  end if;
  return new;
end $$;
create trigger check_pets_allowed before insert or update on public.tenant_preferences
  for each row execute function private.check_pets_allowed();

-- A manager can only be assigned to properties of the landlord they work for.
create function private.check_manager_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.manager_links l join public.properties p on p.organisation_id = l.organisation_id
    where l.id = new.manager_link_id and p.id = new.property_id and l.status = 'active'
  ) then
    raise exception 'Manager is not active for this landlord' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_manager_assignment before insert or update on public.manager_property_assignments
  for each row execute function private.check_manager_assignment();

-- Certificates must belong to the same organisation as their property.
create function private.check_certificate_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.property_id is not null
     and new.organisation_id <> (select p.organisation_id from public.properties p where p.id = new.property_id) then
    raise exception 'Certificate organisation does not match property' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_certificate_org before insert or update on public.certificates
  for each row execute function private.check_certificate_org();

-- Properties cannot move between organisations, be archived, or be switched to
-- Beyond DIY management except through the checked functions.
create function private.guard_property_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.organisation_id <> old.organisation_id
          or new.managed_by_beyond_diy is distinct from old.managed_by_beyond_diy
          or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'Not allowed to change this field' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_property_update before update on public.properties
  for each row execute function private.guard_property_update();

-- -----------------------------------------------------------------------------
-- 12. Row Level Security: enable everywhere, then grant and add policies
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- profiles ---------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_path, wants_hmo_tools) on public.profiles to authenticated;

create policy profiles_read_connected on public.profiles for select to authenticated
  using (deleted_at is null and private.can_see_profile(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- organisations ----------------------------------------------------------
grant select on public.organisations to authenticated;
grant update (name, owner_type) on public.organisations to authenticated;

create policy organisations_read on public.organisations for select to authenticated
  using (private.is_org_owner(id) or private.has_active_manager_link(id));
create policy organisations_update_lead on public.organisations for update to authenticated
  using (private.is_org_lead(id)) with check (private.is_org_lead(id));

-- organisation_members (changes by admin for now) ------------------------
grant select on public.organisation_members to authenticated;
create policy org_members_read on public.organisation_members for select to authenticated
  using (private.is_org_owner(organisation_id));

-- properties -------------------------------------------------------------
grant select on public.properties to authenticated;
grant insert (
  organisation_id, nickname, address_line1, address_line2, town, postcode, property_type, letting_mode,
  property_use, heating_fuel, has_gas_supply, has_solid_fuel_appliance, oil_tank_location, oil_tank_bunded,
  oil_tank_last_serviced_on, stopcock_location, fuse_board_location, out_of_hours_contact_name,
  out_of_hours_contact_phone, pets_allowed, pets_conditions, declared_hmo, latitude, longitude
) on public.properties to authenticated;
grant update (
  nickname, address_line1, address_line2, town, postcode, property_type, letting_mode,
  property_use, heating_fuel, has_gas_supply, has_solid_fuel_appliance, oil_tank_location, oil_tank_bunded,
  oil_tank_last_serviced_on, stopcock_location, fuse_board_location, out_of_hours_contact_name,
  out_of_hours_contact_phone, pets_allowed, pets_conditions, declared_hmo, latitude, longitude
) on public.properties to authenticated;

create policy properties_read on public.properties for select to authenticated
  using (deleted_at is null and (private.can_manage_property(id) or private.is_current_tenant_of_property(id)));
-- Only owners add properties (managers cannot).
create policy properties_insert_owner on public.properties for insert to authenticated
  with check (private.is_org_owner(organisation_id));
create policy properties_update_managers on public.properties for update to authenticated
  using (deleted_at is null and private.can_manage_property(id))
  with check (private.can_manage_property(id));

-- property_access_notes --------------------------------------------------
grant select, insert, update, delete on public.property_access_notes to authenticated;
create policy access_notes_all on public.property_access_notes for all to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));

-- rooms ------------------------------------------------------------------
grant select on public.rooms to authenticated;
grant insert (property_id, name, floor_label, size_sqm, is_ensuite, notes) on public.rooms to authenticated;
grant update (name, floor_label, size_sqm, is_ensuite, notes) on public.rooms to authenticated;

create policy rooms_read on public.rooms for select to authenticated
  using (deleted_at is null and (
    private.can_manage_property(property_id)
    or exists (select 1 from public.tenancies t
               where t.room_id = rooms.id and t.tenant_profile_id = (select auth.uid()) and t.status = 'active')
  ));
create policy rooms_insert on public.rooms for insert to authenticated
  with check (private.can_manage_property(property_id));
create policy rooms_update on public.rooms for update to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));

-- alarms, fire systems, HMO details: managers write, tenants of the property read
grant select, insert, update, delete on public.property_alarms       to authenticated;
grant select, insert, update, delete on public.property_fire_systems to authenticated;
grant select, insert, update, delete on public.property_hmo_details  to authenticated;

create policy alarms_read on public.property_alarms for select to authenticated
  using (private.can_manage_property(property_id) or private.is_current_tenant_of_property(property_id));
create policy alarms_write on public.property_alarms for insert to authenticated
  with check (private.can_manage_property(property_id));
create policy alarms_update on public.property_alarms for update to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));
create policy alarms_delete on public.property_alarms for delete to authenticated
  using (private.can_manage_property(property_id));

create policy fire_read on public.property_fire_systems for select to authenticated
  using (private.can_manage_property(property_id) or private.is_current_tenant_of_property(property_id));
create policy fire_write on public.property_fire_systems for insert to authenticated
  with check (private.can_manage_property(property_id));
create policy fire_update on public.property_fire_systems for update to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));
create policy fire_delete on public.property_fire_systems for delete to authenticated
  using (private.can_manage_property(property_id));

create policy hmo_all on public.property_hmo_details for all to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));

-- certificates -----------------------------------------------------------
grant select, insert, update, delete on public.certificates to authenticated;
create policy certificates_read on public.certificates for select to authenticated
  using (case when property_id is null then private.is_org_owner(organisation_id)
              else private.can_manage_property(property_id) end);
create policy certificates_insert on public.certificates for insert to authenticated
  with check (case when property_id is null then private.is_org_owner(organisation_id)
                   else private.can_manage_property(property_id) end);
create policy certificates_update on public.certificates for update to authenticated
  using (case when property_id is null then private.is_org_owner(organisation_id)
              else private.can_manage_property(property_id) end)
  with check (case when property_id is null then private.is_org_owner(organisation_id)
                   else private.can_manage_property(property_id) end);
create policy certificates_delete on public.certificates for delete to authenticated
  using (case when property_id is null then private.is_org_owner(organisation_id)
              else private.can_manage_property(property_id) end);

-- tenancies --------------------------------------------------------------
grant select on public.tenancies to authenticated;
grant insert (property_id, room_id, household_label, occupants, start_date, end_date) on public.tenancies to authenticated;
grant update (room_id, household_label, occupants, start_date, end_date, status) on public.tenancies to authenticated;

create policy tenancies_read on public.tenancies for select to authenticated
  using (private.can_manage_property(property_id) or tenant_profile_id = (select auth.uid()));
create policy tenancies_insert on public.tenancies for insert to authenticated
  with check (private.can_manage_property(property_id));
create policy tenancies_update on public.tenancies for update to authenticated
  using (private.can_manage_property(property_id)) with check (private.can_manage_property(property_id));

-- safe-access notes: owners and assigned managers ONLY (not tenants, not team members)
grant select, insert, update, delete on public.tenancy_safe_access_notes to authenticated;
create policy safe_notes_all on public.tenancy_safe_access_notes for all to authenticated
  using (private.owns_property(private.tenancy_property(tenancy_id))
         or private.is_assigned_manager(private.tenancy_property(tenancy_id)))
  with check (private.owns_property(private.tenancy_property(tenancy_id))
              or private.is_assigned_manager(private.tenancy_property(tenancy_id)));

-- tenant_preferences: the tenant writes; landlord side reads -------------
grant select on public.tenant_preferences to authenticated;
grant insert (tenancy_id, best_visit_times, has_pets, pet_details, consent_contact, privacy_notice_version, consented_at)
  on public.tenant_preferences to authenticated;
grant update (best_visit_times, has_pets, pet_details, consent_contact, privacy_notice_version, consented_at)
  on public.tenant_preferences to authenticated;

create policy tenant_prefs_read on public.tenant_preferences for select to authenticated
  using (private.is_tenant_of_tenancy(tenancy_id) or private.can_manage_property(private.tenancy_property(tenancy_id)));
create policy tenant_prefs_insert on public.tenant_preferences for insert to authenticated
  with check (private.is_tenant_of_tenancy(tenancy_id));
create policy tenant_prefs_update on public.tenant_preferences for update to authenticated
  using (private.is_tenant_of_tenancy(tenancy_id)) with check (private.is_tenant_of_tenancy(tenancy_id));

-- tenant_invites: read-only through the API; created/redeemed by functions
grant select (id, tenancy_id, expires_at, used_at, revoked_at, created_at) on public.tenant_invites to authenticated;
create policy invites_read on public.tenant_invites for select to authenticated
  using (private.can_manage_property(private.tenancy_property(tenancy_id)));

-- manager links and assignments: read here, change through functions -----
grant select on public.manager_links to authenticated;
create policy manager_links_read on public.manager_links for select to authenticated
  using (private.is_org_owner(organisation_id) or manager_profile_id = (select auth.uid()));

grant select, delete on public.manager_property_assignments to authenticated;
grant insert (manager_link_id, property_id) on public.manager_property_assignments to authenticated;
create policy assignments_read on public.manager_property_assignments for select to authenticated
  using (private.owns_property(property_id)
         or exists (select 1 from public.manager_links l
                    where l.id = manager_link_id and l.manager_profile_id = (select auth.uid())));
-- Only landlords assign (managers cannot assign themselves more properties).
create policy assignments_insert on public.manager_property_assignments for insert to authenticated
  with check (private.owns_property(property_id));
create policy assignments_delete on public.manager_property_assignments for delete to authenticated
  using (private.owns_property(property_id));

-- trade businesses -------------------------------------------------------
grant select on public.trade_businesses to authenticated;
grant insert (owner_profile_id, business_type, trading_name, companies_house_number, vat_number)
  on public.trade_businesses to authenticated;
grant update (trading_name, companies_house_number, vat_number) on public.trade_businesses to authenticated;

create policy businesses_read on public.trade_businesses for select to authenticated
  using (owner_profile_id = (select auth.uid()) or private.is_active_worker_of(id));
create policy businesses_insert on public.trade_businesses for insert to authenticated
  with check (owner_profile_id = (select auth.uid()) and private.current_account_type() = 'tradesperson');
create policy businesses_update on public.trade_businesses for update to authenticated
  using (owner_profile_id = (select auth.uid())) with check (owner_profile_id = (select auth.uid()));

-- worker links: read here, change through functions ----------------------
grant select on public.worker_links to authenticated;
create policy worker_links_read on public.worker_links for select to authenticated
  using (private.owns_business(business_id) or worker_profile_id = (select auth.uid()));

-- verification records: people see their own; only admin changes them ----
grant select on public.account_verifications to authenticated;
create policy verifications_read_own on public.account_verifications for select to authenticated
  using (profile_id = (select auth.uid()));

grant select (id, subject_profile_id, method, checked_on, result, follow_up_on, created_at)
  on public.right_to_work_checks to authenticated;
create policy rtw_read_own on public.right_to_work_checks for select to authenticated
  using (subject_profile_id = (select auth.uid()));

-- plans and prices: visible before sign-in (pricing page) ----------------
grant select on public.plans, public.plan_prices to anon, authenticated;
create policy plans_read on public.plans for select to anon, authenticated using (is_active);
create policy plan_prices_read on public.plan_prices for select to anon, authenticated
  using (exists (select 1 from public.plans p where p.id = plan_id and p.is_active));

-- subscriptions: owners only (managers cannot see or change billing) -----
grant select on public.subscriptions to authenticated;
create policy subscriptions_read_owner on public.subscriptions for select to authenticated
  using (private.is_org_owner(organisation_id));

-- feature flags ----------------------------------------------------------
grant select on public.feature_flags to authenticated;
create policy flags_read on public.feature_flags for select to authenticated using (true);

-- Beyond DIY management --------------------------------------------------
grant select on public.beyond_diy_management to authenticated;
create policy bdm_read on public.beyond_diy_management for select to authenticated
  using (private.owns_property(property_id) or team_member_profile_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 13. Functions the app calls (RPC). All check permissions themselves.
-- -----------------------------------------------------------------------------

-- HMO check: 3+ people forming 3+ households (NI definition; confirm with the NI HMO Unit).
create function public.property_hmo_check(p_property_id uuid)
returns table (occupants integer, households integer, may_need_hmo_licence boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.can_manage_property(p_property_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select coalesce(sum(t.occupants), 0)::integer,
           count(distinct lower(trim(t.household_label)))::integer,
           coalesce(sum(t.occupants), 0) >= 3 and count(distinct lower(trim(t.household_label))) >= 3
    from public.tenancies t
    where t.property_id = p_property_id and t.status <> 'ended';
end $$;

-- Create an 8-character invite code. The plain code is returned ONCE and never stored.
create function public.create_tenant_invite(p_tenancy_id uuid)
returns table (code text, expires_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   -- no 0/O, 1/I/L
  new_code text;
  v_status public.tenancy_status;
  v_expires timestamptz := now() + interval '7 days';
  i int;
  rnd bytea;
begin
  select t.status into v_status from public.tenancies t where t.id = p_tenancy_id;
  if v_status is null or not private.can_manage_property(private.tenancy_property(p_tenancy_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_status <> 'awaiting_tenant' then
    raise exception 'This tenancy already has a tenant or has ended' using errcode = '23514';
  end if;

  -- Only one live code per tenancy: revoke older unused ones.
  update public.tenant_invites set revoked_at = now()
  where tenancy_id = p_tenancy_id and used_at is null and revoked_at is null;

  loop
    rnd := extensions.gen_random_bytes(8);
    new_code := '';
    for i in 0..7 loop
      -- 248 = 31*8 keeps every character equally likely (no modulo bias).
      while get_byte(rnd, i) >= 248 loop
        rnd := set_byte(rnd, i, get_byte(extensions.gen_random_bytes(1), 0));
      end loop;
      new_code := new_code || substr(alphabet, (get_byte(rnd, i) % 31) + 1, 1);
    end loop;
    begin
      insert into public.tenant_invites (tenancy_id, code_hash, expires_at, created_by)
      values (p_tenancy_id, private.hash_invite_code(new_code), v_expires, (select auth.uid()));
      exit;
    exception when unique_violation then
      -- astronomically unlikely; try another code
    end;
  end loop;

  return query select new_code, v_expires;
end $$;

-- A tenant redeems a code. Max 5 failed attempts per 15 minutes per account.
-- Wrong codes RETURN a "not valid" result instead of raising an error, so the
-- failed attempt is saved and counts towards the lockout.
create function public.redeem_tenant_invite(p_code text)
returns table (ok boolean, tenancy_id uuid, message text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  v_invite public.tenant_invites%rowtype;
  failures int;
begin
  if me is null or private.current_account_type() is distinct from 'tenant' then
    raise exception 'Only tenant accounts can use an invite code' using errcode = '42501';
  end if;

  select count(*) into failures from private.invite_attempts a
  where a.profile_id = me and not a.succeeded and a.attempted_at > now() - interval '15 minutes';
  if failures >= 5 then
    return query select false, null::uuid, 'Too many attempts. Try again in 15 minutes.'::text;
    return;
  end if;

  if p_code is not null and upper(trim(p_code)) ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    select * into v_invite from public.tenant_invites i
    where i.code_hash = private.hash_invite_code(p_code)
      and i.used_at is null and i.revoked_at is null and i.expires_at > now()
    for update;
  end if;

  if v_invite.id is null then
    insert into private.invite_attempts (profile_id, succeeded) values (me, false);
    return query select false, null::uuid, 'That code is not valid or has expired.'::text;
    return;
  end if;

  update public.tenant_invites set used_at = now(), used_by = me where id = v_invite.id;
  update public.tenancies t set tenant_profile_id = me, status = 'active'
  where t.id = v_invite.tenancy_id and t.status = 'awaiting_tenant';
  if not found then
    raise exception 'This tenancy is no longer available' using errcode = '23514';
  end if;

  insert into private.invite_attempts (profile_id, succeeded) values (me, true);
  return query select true, v_invite.tenancy_id, 'Welcome to your new home.'::text;
end $$;

-- Landlord invites a manager by email (the manager may not have an account yet).
create function public.invite_manager(p_organisation_id uuid, p_email text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_existing uuid;
  v_link uuid;
begin
  if not private.is_org_lead(p_organisation_id) then
    raise exception 'Only the lead owner can add managers' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  select p.id into v_existing from public.profiles p
  where p.email = v_email and p.account_type = 'manager' and p.deleted_at is null;

  insert into public.manager_links (organisation_id, manager_profile_id, invited_email, initiated_by, status, created_by)
  values (p_organisation_id, v_existing, v_email, 'landlord', 'invited', (select auth.uid()))
  returning id into v_link;
  return v_link;
end $$;

-- Manager accepts or declines a landlord's invite. The invite must match the
-- manager's CONFIRMED email.
create function public.respond_to_manager_invite(p_link_id uuid, p_accept boolean)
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
      decided_at = now()
  where id = p_link_id;
end $$;

-- Manager asks to join a landlord, identified by the lead owner's email.
create function public.request_manager_link(p_landlord_email text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v_org uuid;
begin
  if private.current_account_type() is distinct from 'manager' then
    raise exception 'Only manager accounts can do this' using errcode = '42501';
  end if;
  select m.organisation_id into v_org
  from public.organisation_members m
  join public.profiles p on p.id = m.profile_id
  join public.organisations o on o.id = m.organisation_id
  where p.email = lower(trim(p_landlord_email)) and m.is_lead and o.kind = 'landlord' and o.deleted_at is null
  limit 1;
  -- Same response whether or not the landlord exists, so emails can't be probed.
  if v_org is not null then
    insert into public.manager_links (organisation_id, manager_profile_id, initiated_by, status, created_by)
    values (v_org, me, 'manager', 'requested', me)
    on conflict do nothing;
  end if;
end $$;

-- Landlord approves or declines a manager's request.
create function public.decide_manager_request(p_link_id uuid, p_approve boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.manager_links%rowtype;
begin
  select * into v_link from public.manager_links where id = p_link_id for update;
  if not found or v_link.status <> 'requested' or not private.is_org_lead(v_link.organisation_id) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  update public.manager_links
  set status = case when p_approve then 'active' else 'declined' end::public.link_status, decided_at = now()
  where id = p_link_id;
end $$;

-- Landlord removes a manager (all their property assignments go too).
create function public.revoke_manager(p_link_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.manager_links%rowtype;
begin
  select * into v_link from public.manager_links where id = p_link_id for update;
  if not found or not private.is_org_lead(v_link.organisation_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.manager_links set status = 'revoked', decided_at = now() where id = p_link_id;
  delete from public.manager_property_assignments where manager_link_id = p_link_id;
end $$;

-- Tradesperson (business owner) invites a worker by email.
create function public.invite_worker(p_business_id uuid, p_email text, p_added_via public.worker_added_via)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_link uuid;
begin
  if not private.owns_business(p_business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  insert into public.worker_links (business_id, invited_email, added_via, status, created_by)
  values (p_business_id, v_email, p_added_via, 'invited', (select auth.uid()))
  returning id into v_link;
  return v_link;
end $$;

-- Worker accepts or declines. Email must match their confirmed email.
create function public.respond_to_worker_invite(p_link_id uuid, p_accept boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  v_link public.worker_links%rowtype;
begin
  if private.current_account_type() is distinct from 'worker' then
    raise exception 'Only worker accounts can do this' using errcode = '42501';
  end if;
  select * into v_link from public.worker_links where id = p_link_id for update;
  if not found or v_link.status <> 'invited' or v_link.invited_email is distinct from private.confirmed_email() then
    raise exception 'Invite not found' using errcode = '42501';
  end if;
  if p_accept and exists (select 1 from public.worker_links w where w.worker_profile_id = me and w.status = 'active') then
    raise exception 'You already work for another business. Leave it first.' using errcode = '23505';
  end if;
  update public.worker_links
  set worker_profile_id = me,
      status = case when p_accept then 'active' else 'declined' end::public.link_status,
      decided_at = now()
  where id = p_link_id;
end $$;

-- Business owner ends a worker link, or a worker leaves.
create function public.end_worker_link(p_link_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.worker_links%rowtype;
begin
  select * into v_link from public.worker_links where id = p_link_id for update;
  if not found or not (private.owns_business(v_link.business_id) or v_link.worker_profile_id = (select auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.worker_links set status = 'ended', decided_at = now() where id = p_link_id;
end $$;

-- Pending invites addressed to my confirmed email (managers and workers).
create function public.my_pending_invites()
returns table (kind text, link_id uuid, from_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'manager', l.id, o.name, l.created_at
  from public.manager_links l join public.organisations o on o.id = l.organisation_id
  where l.status = 'invited' and l.invited_email = private.confirmed_email()
  union all
  select 'worker', w.id, b.trading_name, w.created_at
  from public.worker_links w join public.trade_businesses b on b.id = w.business_id
  where w.status = 'invited' and w.invited_email = private.confirmed_email()
$$;

-- Lead owner archives a property (kept for history, hidden from the app).
create function public.archive_property(p_property_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_org_lead(private.property_org(p_property_id)) then
    raise exception 'Only the lead owner can archive a property' using errcode = '42501';
  end if;
  if exists (select 1 from public.tenancies t where t.property_id = p_property_id and t.status = 'active') then
    raise exception 'End all tenancies first' using errcode = '23514';
  end if;
  update public.properties set deleted_at = now() where id = p_property_id;
end $$;

-- Landlord turns on "Beyond DIY manages this" (feature flag must be on).
create function public.enable_beyond_diy_management(
  p_property_id uuid, p_conflict_acknowledged boolean, p_hmo_agent_acknowledged boolean
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_is_hmo boolean;
begin
  if not exists (select 1 from public.feature_flags where key = 'beyond_diy_managed' and enabled) then
    raise exception 'This feature is not available yet' using errcode = '42501';
  end if;
  if not private.is_org_lead(private.property_org(p_property_id)) then
    raise exception 'Only the lead owner can do this' using errcode = '42501';
  end if;
  select declared_hmo into v_is_hmo from public.properties where id = p_property_id;
  if not coalesce(p_conflict_acknowledged, false) or (v_is_hmo and not coalesce(p_hmo_agent_acknowledged, false)) then
    raise exception 'Please read and accept the notices first' using errcode = '23514';
  end if;
  insert into public.beyond_diy_management (property_id, conflict_acknowledged_at, hmo_agent_acknowledged_at, enabled_by)
  values (p_property_id, now(), case when v_is_hmo then now() end, (select auth.uid()))
  on conflict (property_id) do update
    set conflict_acknowledged_at = excluded.conflict_acknowledged_at,
        hmo_agent_acknowledged_at = excluded.hmo_agent_acknowledged_at,
        enabled_by = excluded.enabled_by, enabled_at = now();
  update public.properties set managed_by_beyond_diy = true where id = p_property_id;
end $$;

create function public.disable_beyond_diy_management(p_property_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_org_lead(private.property_org(p_property_id)) then
    raise exception 'Only the lead owner can do this' using errcode = '42501';
  end if;
  update public.properties set managed_by_beyond_diy = false where id = p_property_id;
end $$;

-- Only signed-in users may call these functions.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.property_hmo_check(uuid),
  public.create_tenant_invite(uuid),
  public.redeem_tenant_invite(text),
  public.invite_manager(uuid, text),
  public.respond_to_manager_invite(uuid, boolean),
  public.request_manager_link(text),
  public.decide_manager_request(uuid, boolean),
  public.revoke_manager(uuid),
  public.invite_worker(uuid, text, public.worker_added_via),
  public.respond_to_worker_invite(uuid, boolean),
  public.end_worker_link(uuid),
  public.my_pending_invites(),
  public.archive_property(uuid),
  public.enable_beyond_diy_management(uuid, boolean, boolean),
  public.disable_beyond_diy_management(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 14. Private file storage
--     Paths:  property-documents/{organisation_id}/{property_id}/{file}
--             avatars/{profile_id}/{file}
--             verification-evidence/{profile_id}/{file}
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('property-documents',    'property-documents',    false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'application/pdf']),
  ('avatars',               'avatars',               false,  2097152, array['image/jpeg', 'image/png', 'image/heic']),
  ('verification-evidence', 'verification-evidence', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "bd property docs read" on storage.objects for select to authenticated
  using (bucket_id = 'property-documents'
         and private.can_manage_property(private.try_uuid((storage.foldername(name))[2]))
         and private.property_org(private.try_uuid((storage.foldername(name))[2])) = private.try_uuid((storage.foldername(name))[1]));
create policy "bd property docs insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'property-documents'
              and private.can_manage_property(private.try_uuid((storage.foldername(name))[2]))
              and private.property_org(private.try_uuid((storage.foldername(name))[2])) = private.try_uuid((storage.foldername(name))[1]));
create policy "bd property docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'property-documents'
         and private.owns_property(private.try_uuid((storage.foldername(name))[2])));

create policy "bd avatars own" on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and private.try_uuid((storage.foldername(name))[1]) = (select auth.uid()))
  with check (bucket_id = 'avatars' and private.try_uuid((storage.foldername(name))[1]) = (select auth.uid()));

-- People upload their OWN evidence and can see it; nobody else (admin uses the dashboard).
create policy "bd evidence upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'verification-evidence' and private.try_uuid((storage.foldername(name))[1]) = (select auth.uid()));
create policy "bd evidence read own" on storage.objects for select to authenticated
  using (bucket_id = 'verification-evidence' and private.try_uuid((storage.foldername(name))[1]) = (select auth.uid()));

commit;
