-- =============================================================================
-- Beyond DIY - database schema, Part 0.2 (reporting, jobs, money, reviews)
-- Run AFTER schema.sql (Part 0.1). Does not delete any existing data.
--
-- Money rules (all amounts in whole pence):
--   * Commission is ADDED ON TOP of the tradesperson's price, at the
--     landlord's plan rate at the time the quote is accepted.
--     Example at 8%: 8000 + 640 = 8640  (£80.00 + £6.40 = £86.40)
--   * Rounding: to the nearest penny, half up (confirm with accountant).
--   * Beyond DIY never holds customer money. "held" means held by the payment
--     provider (placeholder for PayPal later) - confirm with a solicitor.
--   * Dispute after the visit, before the work: 35% of the service fee is kept;
--     of that, (100% - plan rate) to the tradesperson and the plan rate to
--     Beyond DIY; everything else is refunded.
--     Example: paid 8640 -> kept 2800 (2576 + 224), refunded 5840.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Types
-- -----------------------------------------------------------------------------
create type public.credential_kind as enum (
  'gas_safe', 'f_gas', 'niceic', 'napit', 'oftec', 'watersafe', 'nfrc', 'public_liability_insurance'
);
create type public.credential_requirement as enum ('legal', 'platform_standard', 'optional_badge');
create type public.issue_status    as enum ('awaiting_approval', 'approved', 'declined', 'cancelled');
create type public.job_status      as enum (
  'needs_category', 'dispatching', 'no_tradesperson', 'accepted', 'service_fee_quoted', 'service_fee_held',
  'parts_quoted', 'parts_accepted', 'closed', 'settled_by_dispute_rule', 'cancelled'
);
create type public.offer_response  as enum ('accepted', 'declined', 'expired');
create type public.quote_kind      as enum ('service_fee', 'parts');
create type public.quote_status    as enum ('submitted', 'accepted', 'declined', 'withdrawn');
create type public.payment_status  as enum ('held', 'awaiting_invoice', 'paid_out', 'released', 'partly_refunded', 'refunded');
create type public.evidence_kind   as enum ('before_photo', 'after_photo', 'part_photo', 'supplier_invoice', 'certificate', 'other');
create type public.review_subject  as enum ('tradesperson', 'landlord', 'tenant');
create type public.review_status   as enum ('visible', 'hidden');
create type public.chat_role       as enum ('user', 'assistant');

-- -----------------------------------------------------------------------------
-- 2. Settings (changeable without code: admin edits in SQL)
-- -----------------------------------------------------------------------------
create table public.app_settings (
  key         text primary key check (key ~ '^[a-z0-9_]{2,60}$'),
  int_value   integer not null,
  description text not null,
  updated_at  timestamptz not null default now()
);
insert into public.app_settings (key, int_value, description) values
  ('dispatch_offer_seconds',  15,   'How long one tradesperson has to accept a job before the next is alerted.'),
  ('default_commission_bps',  800,  'Commission used when a customer has no plan rate yet (800 = 8%).'),
  ('dispute_keep_bps',        3500, 'Share of the service fee kept when a dispute is settled by the standard rule (3500 = 35%).'),
  ('chat_retention_days',     90,   'Assistant chat messages older than this are deleted by private.purge_old_chat().'),
  ('assumed_speed_kmh',       30,   'Used to estimate arrival time from distance (simulated for the demo).');

-- -----------------------------------------------------------------------------
-- 3. Trades, categories and credentials
-- -----------------------------------------------------------------------------
create table public.trades (
  code  text primary key check (code ~ '^[a-z_]{2,40}$'),
  label text not null
);
insert into public.trades (code, label) values
  ('plumbing', 'Plumbing'), ('electrical', 'Electrical'), ('gas', 'Gas'), ('oil_heating', 'Oil heating'),
  ('heat_pump', 'Heat pumps and air conditioning'), ('roofing', 'Roofing'), ('carpentry', 'Carpentry'),
  ('painting', 'Painting and decorating'), ('flooring', 'Flooring'), ('damp_mould', 'Damp and mould'),
  ('drainage', 'Drainage'), ('locks_security', 'Locks and security'), ('appliances', 'Appliance repair'),
  ('handyman', 'Handyman');

create table public.issue_categories (
  code        text primary key check (code ~ '^[a-z_]{2,40}$'),
  label       text not null,
  trade_code  text references public.trades (code),   -- null: decided from the property (heating) or by the landlord (not sure)
  handyman_ok boolean not null default false,          -- gas and electrical are never handyman jobs
  needs_certificate boolean not null default false,    -- strict evidence before closing
  sort_order  integer not null default 0
);
insert into public.issue_categories (code, label, trade_code, handyman_ok, needs_certificate, sort_order) values
  ('plumbing',       'Plumbing',            'plumbing',       false, false, 1),
  ('electrical',     'Electrical',          'electrical',     false, true,  2),
  ('gas',            'Gas',                 'gas',            false, true,  3),
  ('heating',        'Heating',             null,             false, false, 4),
  ('oil_heating',    'Oil heating',         'oil_heating',    false, false, 5),
  ('roofing',        'Roofing',             'roofing',        false, false, 6),
  ('carpentry',      'Carpentry',           'carpentry',      true,  false, 7),
  ('painting',       'Painting',            'painting',       true,  false, 8),
  ('flooring',       'Flooring',            'flooring',       true,  false, 9),
  ('damp_mould',     'Damp and mould',      'damp_mould',     false, false, 10),
  ('drainage',       'Drainage',            'drainage',       false, false, 11),
  ('locks_security', 'Locks and security',  'locks_security', true,  false, 12),
  ('appliances',     'Appliances',          'appliances',     true,  false, 13),
  ('not_sure',       'Not sure',            null,             false, false, 99);

-- Which credentials each trade needs. Same any_of_group = any one of them is enough.
create table public.credential_rules (
  trade_code      text not null,               -- a trade code, or 'all'
  any_of_group    text not null,
  credential_kind public.credential_kind not null,
  requirement     public.credential_requirement not null,
  primary key (trade_code, credential_kind)
);
insert into public.credential_rules (trade_code, any_of_group, credential_kind, requirement) values
  ('gas',         'gas_safe',   'gas_safe',  'legal'),
  ('heat_pump',   'f_gas',      'f_gas',     'legal'),               -- EU F-gas rules apply in NI
  ('electrical',  'elec_body',  'niceic',    'platform_standard'),   -- Beyond DIY standard, not legally required in NI
  ('electrical',  'elec_body',  'napit',     'platform_standard'),
  ('oil_heating', 'oftec',      'oftec',     'platform_standard'),   -- Beyond DIY standard, not legally required in NI
  ('plumbing',    'watersafe',  'watersafe', 'optional_badge'),
  ('roofing',     'nfrc',       'nfrc',      'optional_badge'),
  ('all',         'insurance',  'public_liability_insurance', 'platform_standard');

create table public.business_trades (
  business_id uuid not null references public.trade_businesses (id) on delete cascade,
  trade_code  text not null references public.trades (code),
  primary key (business_id, trade_code)
);

create table public.business_credentials (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.trade_businesses (id) on delete cascade,
  kind            public.credential_kind not null,
  reference       text not null check (length(trim(reference)) between 1 and 60),
  expires_on      date,
  file_path       text,
  status          public.verification_status not null default 'pending',   -- admin only
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (business_id, kind)
);

-- Dispatch needs a base location and an availability switch.
alter table public.trade_businesses
  add column base_latitude  numeric(9,6) check (base_latitude  between 54.0 and 55.4),
  add column base_longitude numeric(9,6) check (base_longitude between -8.3 and -5.4),
  add column is_available   boolean not null default false;

-- -----------------------------------------------------------------------------
-- 4. Issues (reports), photos and jobs
-- -----------------------------------------------------------------------------
create table public.issues (
  id               uuid primary key default gen_random_uuid(),
  property_id      uuid not null references public.properties (id),
  room_id          uuid,
  tenancy_id       uuid references public.tenancies (id) on delete set null,
  reported_by      uuid references public.profiles (id) on delete set null,
  category_code    text not null references public.issue_categories (code),
  description      text not null check (length(trim(description)) between 5 and 2000),
  is_emergency     boolean not null default false,
  emergency_kind   text,       -- gas, carbon_monoxide, fire_smoke, sparks, flooding_electrics
  is_urgent        boolean not null default false,   -- amber, e.g. heating oil leak
  status           public.issue_status not null,
  decided_by       uuid references public.profiles (id) on delete set null,
  decided_at       timestamptz,
  decline_reason   text check (decline_reason is null or length(decline_reason) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (room_id, property_id) references public.rooms (id, property_id)
);
create index issues_property on public.issues (property_id);
create index issues_reporter on public.issues (reported_by);

create table public.issue_photos (
  id          uuid primary key default gen_random_uuid(),
  issue_id    uuid not null references public.issues (id) on delete cascade,
  file_path   text not null,     -- job-media/{issue_id}/{file}
  uploaded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.jobs (
  id                   uuid primary key default gen_random_uuid(),
  issue_id             uuid not null unique references public.issues (id),
  job_code             text not null unique check (job_code ~ '^BD-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$'),
  required_trade       text references public.trades (code),
  status               public.job_status not null,
  assigned_business_id uuid references public.trade_businesses (id) on delete set null,
  assigned_worker_id   uuid references public.profiles (id) on delete set null,   -- null = business owner attends
  accepted_at          timestamptz,
  eta_minutes          integer check (eta_minutes is null or eta_minutes between 1 and 600),
  commission_bps       integer check (commission_bps is null or commission_bps between 0 and 2000),   -- fixed at first quote acceptance
  gas_safe_id_number   text check (gas_safe_id_number is null or gas_safe_id_number ~ '^[0-9]{6,7}$'),
  closed_at            timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index jobs_business on public.jobs (assigned_business_id);

create table public.dispatch_offers (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references public.jobs (id) on delete cascade,
  business_id  uuid not null references public.trade_businesses (id) on delete cascade,
  distance_km  numeric(6,2) not null,
  offered_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  responded_at timestamptz,
  response     public.offer_response,
  unique (job_id, business_id)
);
create unique index dispatch_one_open_offer on public.dispatch_offers (job_id) where response is null;

-- -----------------------------------------------------------------------------
-- 5. Quotes, payments and disputes
-- -----------------------------------------------------------------------------
create table public.quotes (
  id                 uuid primary key default gen_random_uuid(),
  job_id             uuid not null references public.jobs (id) on delete cascade,
  kind               public.quote_kind not null,
  status             public.quote_status not null default 'submitted',
  subtotal_pence     integer not null check (subtotal_pence > 0),
  commission_bps     integer not null check (commission_bps between 0 and 2000),
  commission_pence   integer not null check (commission_pence >= 0),
  total_pence        integer not null,
  vat_included_pence integer check (vat_included_pence is null or vat_included_pence >= 0),
  submitted_by       uuid references public.profiles (id) on delete set null,
  submitted_at       timestamptz not null default now(),
  decided_by         uuid references public.profiles (id) on delete set null,
  decided_at         timestamptz,
  dispute_terms_version text,          -- which version of the dispute rule the landlord accepted
  decline_reason     text check (decline_reason is null or length(decline_reason) <= 500),
  check (total_pence = subtotal_pence + commission_pence),
  check (vat_included_pence is null or vat_included_pence <= subtotal_pence)
);
create unique index quotes_one_live_per_kind on public.quotes (job_id, kind) where status in ('submitted', 'accepted');

create table public.quote_lines (
  id               uuid primary key default gen_random_uuid(),
  quote_id         uuid not null references public.quotes (id) on delete cascade,
  line_no          integer not null check (line_no between 1 and 50),
  description      text not null check (length(trim(description)) between 1 and 200),
  quantity         numeric(8,2) not null check (quantity > 0),
  unit_price_pence integer not null check (unit_price_pence >= 0),
  line_total_pence integer not null check (line_total_pence >= 0),
  unique (quote_id, line_no)
);

create table public.payments (
  id                       uuid primary key default gen_random_uuid(),
  job_id                   uuid not null references public.jobs (id),
  quote_id                 uuid not null unique references public.quotes (id),
  status                   public.payment_status not null,
  amount_pence             integer not null check (amount_pence > 0),        -- what the landlord paid
  tradesperson_share_pence integer not null default 0 check (tradesperson_share_pence >= 0),
  platform_share_pence     integer not null default 0 check (platform_share_pence >= 0),
  refunded_pence           integer not null default 0 check (refunded_pence >= 0),
  provider                 text not null default 'placeholder',
  provider_reference       text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (tradesperson_share_pence + platform_share_pence + refunded_pence <= amount_pence)
);

create table public.disputes (
  id                       uuid primary key default gen_random_uuid(),
  job_id                   uuid not null unique references public.jobs (id),
  opened_by                uuid references public.profiles (id) on delete set null,
  reason                   text not null check (length(trim(reason)) between 5 and 1000),
  service_paid_pence       integer not null,
  kept_pence               integer not null,
  tradesperson_share_pence integer not null,
  platform_share_pence     integer not null,
  refunded_pence           integer not null,
  rule_version             text not null,
  created_at               timestamptz not null default now(),
  check (kept_pence = tradesperson_share_pence + platform_share_pence),
  check (kept_pence + refunded_pence = service_paid_pence)
);

-- -----------------------------------------------------------------------------
-- 6. Evidence
-- -----------------------------------------------------------------------------
create table public.job_evidence (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references public.jobs (id) on delete cascade,
  kind         public.evidence_kind not null,
  file_path    text not null,     -- job-media/{issue_id}/evidence/{file}
  batch_number text check (batch_number is null or length(trim(batch_number)) between 1 and 60),
  notes        text check (notes is null or length(notes) <= 500),
  uploaded_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  check (kind <> 'part_photo' or batch_number is not null)    -- part photos must show a batch number
);
create index job_evidence_job on public.job_evidence (job_id);

-- -----------------------------------------------------------------------------
-- 7. Reviews (both ways)
-- -----------------------------------------------------------------------------
create table public.reviews (
  id                  uuid primary key default gen_random_uuid(),
  job_id              uuid not null references public.jobs (id),
  author_id           uuid references public.profiles (id) on delete set null,
  subject_kind        public.review_subject not null,
  subject_profile_id  uuid references public.profiles (id) on delete cascade,        -- landlord or tenant
  subject_business_id uuid references public.trade_businesses (id) on delete cascade, -- tradesperson
  rating              smallint not null check (rating between 1 and 5),
  body                text check (body is null or length(body) <= 1000),
  status              public.review_status not null default 'visible',
  moderation_reason   text,     -- required whenever a review is hidden
  moderated_at        timestamptz,
  created_at          timestamptz not null default now(),
  check ((subject_kind = 'tradesperson') = (subject_business_id is not null)),
  check (status = 'visible' or moderation_reason is not null)
);
create unique index reviews_one_per_author_subject on public.reviews (job_id, author_id, subject_kind);

create table public.review_replies (
  review_id  uuid primary key references public.reviews (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null,
  body       text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table public.review_reports (
  id          uuid primary key default gen_random_uuid(),
  review_id   uuid not null references public.reviews (id) on delete cascade,
  reported_by uuid references public.profiles (id) on delete set null,
  reason      text not null check (length(trim(reason)) between 5 and 500),
  created_at  timestamptz not null default now(),
  unique (review_id, reported_by)
);

-- -----------------------------------------------------------------------------
-- 8. Assistant chat log (scripted for the demo; nothing leaves Supabase)
-- -----------------------------------------------------------------------------
create table public.assistant_messages (
  id         bigint generated always as identity primary key,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  role       public.chat_role not null,
  content    text not null check (length(content) between 1 and 4000),
  responder  text not null default 'scripted' check (responder in ('scripted', 'model')),
  created_at timestamptz not null default now()
);
create index assistant_messages_profile on public.assistant_messages (profile_id, created_at);

-- -----------------------------------------------------------------------------
-- 9. Helper functions
-- -----------------------------------------------------------------------------
create function private.setting(p_key text) returns integer
language sql stable security definer set search_path = '' as $$
  select s.int_value from public.app_settings s where s.key = p_key
$$;

-- Percentage of an amount in basis points, rounded to the nearest penny, half up.
create function private.pct_round(amount_pence bigint, bps integer) returns integer
language sql immutable set search_path = '' as $$
  select ((amount_pence * bps + 5000) / 10000)::integer
$$;

create function private.distance_km(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric) returns numeric
language sql immutable set search_path = '' as $$
  select round((6371 * 2 * asin(sqrt(
    power(sin(radians((lat2 - lat1) / 2)), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians((lng2 - lng1) / 2)), 2)
  )))::numeric, 2)
$$;

-- Hard-coded emergency rules. These run in the database as well as in the app,
-- so a report can never be stored as "not an emergency" when it says otherwise.
create function private.detect_emergency(p_category text, p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare t text := lower(coalesce(p_text, ''));
begin
  if t ~ '(smell(s|ing)? (of )?gas|gas (smell|leak)|leaking gas)' then return 'gas'; end if;
  if t ~ '(carbon monoxide|\mco alarm|\mco detector)' then return 'carbon_monoxide'; end if;
  if t ~ '(\mfire\M|on fire|flames|\msmoke\M|smoking (socket|plug|appliance))' then return 'fire_smoke'; end if;
  if t ~ '(spark|arcing|burning smell from (socket|plug|switch|fuse))' then return 'sparks'; end if;
  if t ~ '(flood|water|leak)' and t ~ '(socket|electric|fuse|light fitting|wiring|plug)' then return 'flooding_electrics'; end if;
  return null;
end $$;

create function private.detect_urgent(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select lower(coalesce(p_text, '')) ~ '((heating )?oil (leak|spill|smell)|leaking oil|oil tank leak)'
$$;

-- Which trade a category needs at a given property.
create function private.required_trade(p_category text, p_property uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_category = 'heating' then
      case p.heating_fuel
        when 'oil' then 'oil_heating'
        when 'mains_gas' then 'gas'
        when 'lpg' then 'gas'
        when 'heat_pump' then 'heat_pump'
        when 'electric' then 'electrical'
        else 'plumbing'
      end
    else c.trade_code
  end
  from public.issue_categories c, public.properties p
  where c.code = p_category and p.id = p_property
$$;

-- Has the business got every legal and platform-standard credential for a trade,
-- verified and in date?
create function private.has_trade_credentials(p_business uuid, p_trade text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_trades bt where bt.business_id = p_business and bt.trade_code = p_trade)
     and not exists (
       select 1 from public.credential_rules r
       where r.trade_code in (p_trade, 'all') and r.requirement in ('legal', 'platform_standard')
         and not exists (
           select 1 from public.credential_rules r2
           join public.business_credentials c on c.kind = r2.credential_kind and c.business_id = p_business
           where r2.trade_code = r.trade_code and r2.any_of_group = r.any_of_group
             and c.status = 'verified' and (c.expires_on is null or c.expires_on >= current_date)
         )
     )
$$;

-- Nobody goes live until verified: business, owner account and credentials.
create function private.business_is_live(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trade_businesses b
    join public.account_verifications v on v.profile_id = b.owner_profile_id
    join public.profiles p on p.id = b.owner_profile_id
    where b.id = p_business and b.verification_status = 'verified' and v.status = 'verified' and p.deleted_at is null
  )
$$;

create function private.business_eligible_for(p_business uuid, p_trade text, p_category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.business_is_live(p_business)
     and (private.has_trade_credentials(p_business, p_trade)
          or (coalesce((select c.handyman_ok from public.issue_categories c where c.code = p_category), false)
              and p_trade not in ('gas', 'electrical', 'heat_pump')
              and private.has_trade_credentials(p_business, 'handyman')))
$$;

create function private.job_property(p_job uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select i.property_id from public.jobs j join public.issues i on i.id = j.issue_id where j.id = p_job
$$;

create function private.issue_property(p_issue uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select i.property_id from public.issues i where i.id = p_issue
$$;

-- The signed-in user is the assigned business owner or the assigned worker.
create function private.is_on_job(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    left join public.trade_businesses b on b.id = j.assigned_business_id
    where j.id = p_job
      and j.status not in ('needs_category', 'dispatching', 'no_tradesperson', 'cancelled')
      and (b.owner_profile_id = (select auth.uid()) or j.assigned_worker_id = (select auth.uid()))
  )
$$;

create function private.is_business_owner_on_job(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j join public.trade_businesses b on b.id = j.assigned_business_id
    where j.id = p_job and b.owner_profile_id = (select auth.uid())
      and j.status not in ('needs_category', 'dispatching', 'no_tradesperson', 'cancelled')
  )
$$;

-- Reporter, tenant of the tenancy, property manager side, or someone on the job.
create function private.can_view_issue(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issues i
    where i.id = p_issue
      and (i.reported_by = (select auth.uid())
           or private.can_manage_property(i.property_id)
           or (i.tenancy_id is not null and private.is_tenant_of_tenancy(i.tenancy_id))
           or exists (select 1 from public.jobs j where j.issue_id = i.id and private.is_on_job(j.id)))
  )
$$;

-- A viewer who may see reviews about tenants: a live tradesperson or a verified active worker.
create function private.is_verified_trade_viewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trade_businesses b
                 where b.owner_profile_id = (select auth.uid()) and private.business_is_live(b.id))
      or exists (select 1 from public.worker_links w
                 join public.account_verifications v on v.profile_id = w.worker_profile_id
                 where w.worker_profile_id = (select auth.uid()) and w.status = 'active' and v.status = 'verified'
                   and private.business_is_live(w.business_id))
$$;

create function private.commission_bps_for_property(p_property uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.commission_bps_snapshot from public.subscriptions s
     join public.properties p on p.organisation_id = s.organisation_id
     where p.id = p_property and s.status in ('trialing', 'active', 'past_due')
     limit 1),
    private.setting('default_commission_bps')
  )
$$;

create function private.new_job_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  code text;
  rnd bytea;
  i int;
begin
  loop
    rnd := extensions.gen_random_bytes(4);
    code := 'BD-';
    for i in 0..3 loop
      while get_byte(rnd, i) >= 248 loop
        rnd := set_byte(rnd, i, get_byte(extensions.gen_random_bytes(1), 0));
      end loop;
      code := code || substr(alphabet, (get_byte(rnd, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.jobs j where j.job_code = code);
  end loop;
  return code;
end $$;

-- Offer the job to the closest eligible tradesperson who has not been offered it yet.
create function private.offer_next(p_job uuid) returns uuid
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
    and not exists (select 1 from public.dispatch_offers o where o.job_id = p_job and o.business_id = b.id)
  order by 2 asc, b.id
  limit 1;

  if v_biz is null then
    update public.jobs set status = 'no_tradesperson' where id = p_job;
    return null;
  end if;

  insert into public.dispatch_offers (job_id, business_id, distance_km, expires_at)
  values (p_job, v_biz, v_dist, now() + make_interval(secs => private.setting('dispatch_offer_seconds')))
  returning id into v_offer;
  return v_offer;
end $$;

-- Create the job for an approved issue and start dispatch.
create function private.create_job_for_issue(p_issue uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_issue public.issues%rowtype;
  v_trade text;
  v_job uuid;
begin
  select * into v_issue from public.issues where id = p_issue;
  v_trade := private.required_trade(v_issue.category_code, v_issue.property_id);
  insert into public.jobs (issue_id, job_code, required_trade, status)
  values (p_issue, private.new_job_code(), v_trade,
          case when v_trade is null then 'needs_category' else 'dispatching' end::public.job_status)
  returning id into v_job;
  if v_trade is not null then
    perform private.offer_next(v_job);
  end if;
  return v_job;
end $$;

-- Delete assistant messages older than the retention period. Admin runs:
--   select private.purge_old_chat();
create function private.purge_old_chat() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.assistant_messages
  where created_at < now() - make_interval(days => private.setting('chat_retention_days'));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on all functions in schema private from public;
grant execute on function
  private.can_view_issue(uuid), private.is_on_job(uuid), private.is_business_owner_on_job(uuid),
  private.job_property(uuid), private.issue_property(uuid), private.is_verified_trade_viewer(),
  private.business_is_live(uuid)
to authenticated;
-- Re-grant the Part 0.1 helpers used in policies (the revoke above covers all private functions).
grant execute on function
  private.try_uuid(text), private.current_account_type(), private.is_org_owner(uuid), private.is_org_lead(uuid),
  private.has_active_manager_link(uuid), private.is_assigned_manager(uuid), private.is_assigned_team_member(uuid),
  private.property_org(uuid), private.owns_property(uuid), private.can_manage_property(uuid),
  private.is_current_tenant_of_property(uuid), private.is_tenant_of_tenancy(uuid), private.tenancy_property(uuid),
  private.owns_business(uuid), private.is_active_worker_of(uuid), private.can_see_profile(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Triggers
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['app_settings', 'business_credentials', 'issues', 'jobs', 'payments'] loop
    execute format('create trigger touch_updated_at before update on public.%I
                    for each row execute function private.touch_updated_at()', t);
  end loop;
  foreach t in array array['app_settings', 'business_credentials', 'business_trades', 'issues', 'jobs',
                           'dispatch_offers', 'quotes', 'payments', 'disputes', 'reviews', 'review_reports'] loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function private.audit_row(%L)', t,
                   case when t = 'app_settings' then 'key' when t = 'business_trades' then 'business_id' else 'id' end);
  end loop;
end $$;

-- Editing a verified credential sends it back to review.
create function private.credential_back_to_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.kind is distinct from old.kind or new.reference is distinct from old.reference
          or new.expires_on is distinct from old.expires_on or new.file_path is distinct from old.file_path) then
    new.status := 'pending';
    new.reviewed_at := null;
  end if;
  return new;
end $$;
create trigger credential_back_to_review before update on public.business_credentials
  for each row execute function private.credential_back_to_review();

-- New credentials from the app always start as pending.
create function private.credential_insert_pending() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.status := 'pending';
    new.reviewed_at := null;
  end if;
  return new;
end $$;
create trigger credential_insert_pending before insert on public.business_credentials
  for each row execute function private.credential_insert_pending();

-- When the supplier invoice is uploaded, an accepted parts payment is paid out.
create function private.release_parts_on_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'supplier_invoice' then
    update public.payments pay
    set status = 'paid_out',
        tradesperson_share_pence = q.subtotal_pence,
        platform_share_pence = q.commission_pence
    from public.quotes q
    where pay.quote_id = q.id and q.job_id = new.job_id and q.kind = 'parts' and pay.status = 'awaiting_invoice';
  end if;
  return new;
end $$;
create trigger release_parts_on_invoice after insert on public.job_evidence
  for each row execute function private.release_parts_on_invoice();

-- Evidence can only be added while the job is open.
create function private.check_evidence_job_open() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.jobs j where j.id = new.job_id
                 and j.status in ('accepted', 'service_fee_quoted', 'service_fee_held', 'parts_quoted', 'parts_accepted')) then
    raise exception 'This job is not open for evidence' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_evidence_job_open before insert on public.job_evidence
  for each row execute function private.check_evidence_job_open();

-- -----------------------------------------------------------------------------
-- 11. Row Level Security and grants
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'app_settings', 'trades', 'issue_categories', 'credential_rules', 'business_trades', 'business_credentials',
    'issues', 'issue_photos', 'jobs', 'dispatch_offers', 'quotes', 'quote_lines', 'payments', 'disputes',
    'job_evidence', 'reviews', 'review_replies', 'review_reports', 'assistant_messages'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Reference data: readable by signed-in users.
grant select on public.app_settings, public.trades, public.issue_categories, public.credential_rules to authenticated;
create policy settings_read   on public.app_settings     for select to authenticated using (true);
create policy trades_read     on public.trades           for select to authenticated using (true);
create policy categories_read on public.issue_categories for select to authenticated using (true);
create policy cred_rules_read on public.credential_rules for select to authenticated using (true);

-- Business trades and credentials: the business owner manages; status is admin only.
grant select, insert, delete on public.business_trades to authenticated;
create policy biz_trades_read on public.business_trades for select to authenticated
  using (private.owns_business(business_id));
create policy biz_trades_insert on public.business_trades for insert to authenticated
  with check (private.owns_business(business_id));
create policy biz_trades_delete on public.business_trades for delete to authenticated
  using (private.owns_business(business_id));

grant select on public.business_credentials to authenticated;
grant insert (business_id, kind, reference, expires_on, file_path) on public.business_credentials to authenticated;
grant update (reference, expires_on, file_path) on public.business_credentials to authenticated;
create policy creds_read on public.business_credentials for select to authenticated
  using (private.owns_business(business_id));
create policy creds_insert on public.business_credentials for insert to authenticated
  with check (private.owns_business(business_id));
create policy creds_update on public.business_credentials for update to authenticated
  using (private.owns_business(business_id)) with check (private.owns_business(business_id));

-- Availability and base location: the business owner can update these.
grant update (base_latitude, base_longitude, is_available) on public.trade_businesses to authenticated;

-- Issues: read only; created and decided through functions.
grant select on public.issues to authenticated;
create policy issues_read on public.issues for select to authenticated using (private.can_view_issue(id));

grant select on public.issue_photos to authenticated;
grant insert (issue_id, file_path) on public.issue_photos to authenticated;
create policy issue_photos_read on public.issue_photos for select to authenticated using (private.can_view_issue(issue_id));
create policy issue_photos_insert on public.issue_photos for insert to authenticated
  with check (private.can_view_issue(issue_id)
              and (select i.reported_by from public.issues i where i.id = issue_id) = (select auth.uid())
               or private.can_manage_property(private.issue_property(issue_id)));

-- Jobs: property side, reporter/tenant, and the people on the job. No direct writes.
grant select on public.jobs to authenticated;
create policy jobs_read on public.jobs for select to authenticated
  using (private.can_view_issue(issue_id) or private.is_on_job(id));

-- Offers: the business being asked, and the property side (for the countdown).
grant select on public.dispatch_offers to authenticated;
create policy offers_read on public.dispatch_offers for select to authenticated
  using (private.owns_business(business_id) or private.can_manage_property(private.job_property(job_id)));

-- Quotes and lines: property owners/managers and the business on the job. Tenants never see prices.
grant select on public.quotes, public.quote_lines to authenticated;
create policy quotes_read on public.quotes for select to authenticated
  using (private.can_manage_property(private.job_property(job_id)) or private.is_business_owner_on_job(job_id));
create policy quote_lines_read on public.quote_lines for select to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_id
                 and (private.can_manage_property(private.job_property(q.job_id)) or private.is_business_owner_on_job(q.job_id))));

-- Payments and disputes: property OWNERS and the business owner only (managers cannot see money).
grant select on public.payments, public.disputes to authenticated;
create policy payments_read on public.payments for select to authenticated
  using (private.owns_property(private.job_property(job_id)) or private.is_business_owner_on_job(job_id));
create policy disputes_read on public.disputes for select to authenticated
  using (private.owns_property(private.job_property(job_id)) or private.is_business_owner_on_job(job_id));

-- Evidence: people on the job add it; property side and people on the job see it.
grant select on public.job_evidence to authenticated;
grant insert (job_id, kind, file_path, batch_number, notes) on public.job_evidence to authenticated;
create policy evidence_read on public.job_evidence for select to authenticated
  using (private.is_on_job(job_id) or private.can_manage_property(private.job_property(job_id)));
create policy evidence_insert on public.job_evidence for insert to authenticated
  with check (private.is_on_job(job_id));

-- Reviews: about tradespeople and landlords - every signed-in user.
-- About tenants - only verified tradespeople, the tenant and the author.
-- Hidden reviews - only the author and the subject (with the reason).
grant select on public.reviews to authenticated;
create policy reviews_read on public.reviews for select to authenticated
  using (
    author_id = (select auth.uid())
    or subject_profile_id = (select auth.uid())
    or (subject_business_id is not null and private.owns_business(subject_business_id))
    or (status = 'visible' and (
          subject_kind in ('tradesperson', 'landlord')
          or (subject_kind = 'tenant' and private.is_verified_trade_viewer())))
  );

grant select on public.review_replies to authenticated;
create policy replies_read on public.review_replies for select to authenticated
  using (exists (select 1 from public.reviews r where r.id = review_id));   -- inherits review visibility

grant select on public.review_reports to authenticated;
create policy review_reports_read_own on public.review_reports for select to authenticated
  using (reported_by = (select auth.uid()));

-- Assistant chat: each person sees and writes only their own messages.
grant select on public.assistant_messages to authenticated;
grant insert (role, content, responder) on public.assistant_messages to authenticated;
create policy chat_read_own on public.assistant_messages for select to authenticated
  using (profile_id = (select auth.uid()));
create policy chat_insert_own on public.assistant_messages for insert to authenticated
  with check (profile_id = (select auth.uid()) and responder = 'scripted');

-- -----------------------------------------------------------------------------
-- 12. App functions (RPC)
-- -----------------------------------------------------------------------------

-- Report a problem. Emergency rules run first, in the database.
create function public.report_issue(
  p_property_id uuid, p_room_id uuid, p_category text, p_description text, p_app_flagged_emergency boolean default false
) returns table (issue_id uuid, job_id uuid, status public.issue_status, is_emergency boolean, emergency_kind text, is_urgent boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  v_tenancy uuid;
  v_is_manager_side boolean := private.can_manage_property(p_property_id);
  v_kind text := private.detect_emergency(p_category, p_description);
  v_emergency boolean;
  v_urgent boolean := private.detect_urgent(p_description);
  v_status public.issue_status;
  v_issue uuid;
  v_job uuid;
begin
  if me is null then
    raise exception 'Please sign in' using errcode = '42501';
  end if;
  select t.id into v_tenancy from public.tenancies t
  where t.property_id = p_property_id and t.tenant_profile_id = me and t.status = 'active'
  limit 1;
  if v_tenancy is null and not v_is_manager_side then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.issue_categories c where c.code = p_category) then
    raise exception 'Choose a category' using errcode = '22023';
  end if;

  v_emergency := v_kind is not null or coalesce(p_app_flagged_emergency, false);
  if v_emergency and v_kind is null then v_kind := 'reported_by_user'; end if;
  -- Send emergencies to the right trade, whatever category was picked.
  if v_kind in ('gas', 'carbon_monoxide') then
    p_category := 'gas';
  elsif v_kind in ('sparks', 'flooding_electrics') then
    p_category := 'electrical';
  end if;

  -- Tenant reports wait for the landlord, except emergencies.
  v_status := case when v_is_manager_side or v_emergency then 'approved' else 'awaiting_approval' end;

  insert into public.issues (property_id, room_id, tenancy_id, reported_by, category_code, description,
                             is_emergency, emergency_kind, is_urgent, status, decided_at)
  values (p_property_id, p_room_id, v_tenancy, me, p_category, trim(p_description),
          v_emergency, v_kind, v_urgent, v_status, case when v_status = 'approved' then now() end)
  returning id into v_issue;

  if v_status = 'approved' then
    v_job := private.create_job_for_issue(v_issue);
  end if;

  return query select v_issue, v_job, v_status, v_emergency, v_kind, v_urgent;
end $$;

-- Landlord (owner or assigned manager) approves or declines a tenant's report.
-- For "not sure" reports the landlord can set the right category here.
create function public.decide_issue(p_issue_id uuid, p_approve boolean, p_category text default null, p_reason text default null)
returns uuid   -- the job id when approved
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_issue public.issues%rowtype;
  v_job uuid;
begin
  select * into v_issue from public.issues where id = p_issue_id for update;
  if not found or not private.can_manage_property(v_issue.property_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_issue.status <> 'awaiting_approval' then
    raise exception 'This report has already been decided' using errcode = '23514';
  end if;
  if p_category is not null then
    if not exists (select 1 from public.issue_categories c where c.code = p_category) then
      raise exception 'Choose a category' using errcode = '22023';
    end if;
    update public.issues set category_code = p_category where id = p_issue_id;
  end if;
  update public.issues
  set status = case when p_approve then 'approved' else 'declined' end::public.issue_status,
      decided_by = (select auth.uid()), decided_at = now(),
      decline_reason = case when p_approve then null else left(p_reason, 500) end
  where id = p_issue_id;
  if p_approve then
    v_job := private.create_job_for_issue(p_issue_id);
  end if;
  return v_job;
end $$;

-- Landlord sets the category on a job that needs one, which starts dispatch.
create function public.set_job_category(p_job_id uuid, p_category text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_trade text;
begin
  if not private.can_manage_property(private.job_property(p_job_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs where id = p_job_id and status = 'needs_category') then
    raise exception 'This job already has a category' using errcode = '23514';
  end if;
  update public.issues set category_code = p_category where id = (select issue_id from public.jobs where id = p_job_id);
  v_trade := private.required_trade(p_category, private.job_property(p_job_id));
  if v_trade is null then
    raise exception 'Choose a specific category' using errcode = '22023';
  end if;
  update public.jobs set required_trade = v_trade, status = 'dispatching' where id = p_job_id;
  perform private.offer_next(p_job_id);
end $$;

-- Called by the app when a countdown ends: expires the current offer and alerts the next person.
create function public.dispatch_tick(p_job_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not (private.can_manage_property(private.job_property(p_job_id))
          or exists (select 1 from public.issues i join public.jobs j on j.issue_id = i.id
                     where j.id = p_job_id and i.reported_by = (select auth.uid()))
          or exists (select 1 from public.dispatch_offers o join public.trade_businesses b on b.id = o.business_id
                     where o.job_id = p_job_id and b.owner_profile_id = (select auth.uid()))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.dispatch_offers set response = 'expired', responded_at = now()
  where job_id = p_job_id and response is null and expires_at <= now();
  perform private.offer_next(p_job_id);
end $$;

-- What a tradesperson sees BEFORE accepting: no address, only the area and distance.
create function public.my_job_offers()
returns table (offer_id uuid, job_code text, category text, description text, area text,
               distance_km numeric, is_emergency boolean, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, j.job_code, c.label, i.description, split_part(p.postcode, ' ', 1) || ', ' || p.town,
         o.distance_km, i.is_emergency, o.expires_at
  from public.dispatch_offers o
  join public.trade_businesses b on b.id = o.business_id
  join public.jobs j on j.id = o.job_id
  join public.issues i on i.id = j.issue_id
  join public.issue_categories c on c.code = i.category_code
  join public.properties p on p.id = i.property_id
  where b.owner_profile_id = (select auth.uid()) and o.response is null and o.expires_at > now()
$$;

-- Accept or decline an offer. Optionally send a verified worker instead of attending yourself.
create function public.respond_to_offer(p_offer_id uuid, p_accept boolean, p_worker_id uuid default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_offer public.dispatch_offers%rowtype;
  v_owner uuid;
begin
  select * into v_offer from public.dispatch_offers where id = p_offer_id for update;
  select b.owner_profile_id into v_owner from public.trade_businesses b where b.id = v_offer.business_id;
  if not found or v_owner is distinct from (select auth.uid()) then
    raise exception 'Offer not found' using errcode = '42501';
  end if;
  if v_offer.response is not null or v_offer.expires_at <= now() then
    raise exception 'This offer has expired' using errcode = '23514';
  end if;

  if not p_accept then
    update public.dispatch_offers set response = 'declined', responded_at = now() where id = p_offer_id;
    perform private.offer_next(v_offer.job_id);
    return;
  end if;

  if not private.business_is_live(v_offer.business_id) then
    raise exception 'Your account is not verified yet' using errcode = '42501';
  end if;
  -- Only verified workers of this business may attend.
  if p_worker_id is not null and not exists (
    select 1 from public.worker_links w join public.account_verifications v on v.profile_id = w.worker_profile_id
    where w.business_id = v_offer.business_id and w.worker_profile_id = p_worker_id
      and w.status = 'active' and v.status = 'verified'
  ) then
    raise exception 'This worker has not passed verification and cannot attend jobs' using errcode = '42501';
  end if;

  update public.dispatch_offers set response = 'accepted', responded_at = now() where id = p_offer_id;
  update public.jobs
  set status = 'accepted', assigned_business_id = v_offer.business_id, assigned_worker_id = p_worker_id,
      accepted_at = now(),
      eta_minutes = greatest(5, ceil(v_offer.distance_km / private.setting('assumed_speed_kmh') * 60)::integer + 5)
  where id = v_offer.job_id and status = 'dispatching';
  if not found then
    raise exception 'This job is no longer available' using errcode = '23514';
  end if;
end $$;

-- The job address: only for the people on the job, and only after accepting.
create function public.job_address(p_job_id uuid)
returns table (address_line1 text, address_line2 text, town text, postcode text, room_name text,
               access_notes text, best_visit_times text, latitude numeric, longitude numeric)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_on_job(p_job_id) then
    raise exception 'The address is shown after you accept the job' using errcode = '42501';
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

-- Who is coming: name, photo and job code, for the tenant and the landlord side.
create function public.job_attendee(p_job_id uuid)
returns table (job_code text, attendee_name text, attendee_avatar_path text, business_name text,
               eta_minutes integer, is_verified boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.jobs j where j.id = p_job_id and private.can_view_issue(j.issue_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select j.job_code, p.full_name, p.avatar_path, b.trading_name, j.eta_minutes, true
    from public.jobs j
    join public.trade_businesses b on b.id = j.assigned_business_id
    join public.profiles p on p.id = coalesce(j.assigned_worker_id, b.owner_profile_id)
    where j.id = p_job_id and j.accepted_at is not null;
end $$;

-- Tradesperson sends a quote. p_lines: [{"description": "...", "quantity": 1, "unit_price_pence": 8000}, ...]
create function public.submit_quote(p_job_id uuid, p_kind public.quote_kind, p_lines jsonb, p_vat_included_pence integer default null)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
  v_quote uuid;
  v_line jsonb;
  v_n int := 0;
  v_subtotal bigint := 0;
  v_line_total bigint;
  v_bps integer;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not private.is_business_owner_on_job(p_job_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_kind = 'service_fee' and v_job.status <> 'accepted' then
    raise exception 'A service fee quote can only be sent after accepting the job' using errcode = '23514';
  end if;
  if p_kind = 'parts' and v_job.status <> 'service_fee_held' then
    raise exception 'A parts quote can only be sent after the service fee is paid' using errcode = '23514';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception 'Add between 1 and 50 lines' using errcode = '22023';
  end if;
  if p_kind = 'service_fee' and jsonb_array_length(p_lines) <> 1 then
    raise exception 'A service fee quote has exactly one line' using errcode = '22023';
  end if;

  v_bps := coalesce(v_job.commission_bps, private.commission_bps_for_property(private.job_property(p_job_id)));

  insert into public.quotes (job_id, kind, subtotal_pence, commission_bps, commission_pence, total_pence,
                             vat_included_pence, submitted_by)
  values (p_job_id, p_kind, 1, v_bps, 0, 1, null, (select auth.uid()))
  returning id into v_quote;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_n := v_n + 1;
    if (v_line ->> 'quantity')::numeric <= 0 or (v_line ->> 'unit_price_pence')::integer < 0 then
      raise exception 'Line % has an invalid amount', v_n using errcode = '22023';
    end if;
    -- Each line rounds to the nearest penny, half up.
    v_line_total := round((v_line ->> 'quantity')::numeric * (v_line ->> 'unit_price_pence')::integer);
    v_subtotal := v_subtotal + v_line_total;
    insert into public.quote_lines (quote_id, line_no, description, quantity, unit_price_pence, line_total_pence)
    values (v_quote, v_n, trim(v_line ->> 'description'), (v_line ->> 'quantity')::numeric,
            (v_line ->> 'unit_price_pence')::integer, v_line_total);
  end loop;

  if v_subtotal <= 0 or v_subtotal > 10000000 then
    raise exception 'The quote total must be between 1p and £100,000' using errcode = '22023';
  end if;
  if p_vat_included_pence is not null and (p_vat_included_pence < 0 or p_vat_included_pence > v_subtotal) then
    raise exception 'VAT amount is not valid' using errcode = '22023';
  end if;

  update public.quotes
  set subtotal_pence = v_subtotal,
      commission_pence = private.pct_round(v_subtotal, v_bps),
      total_pence = v_subtotal + private.pct_round(v_subtotal, v_bps),
      vat_included_pence = p_vat_included_pence
  where id = v_quote;

  update public.jobs
  set status = case when p_kind = 'service_fee' then 'service_fee_quoted' else 'parts_quoted' end::public.job_status
  where id = p_job_id;
  return v_quote;
end $$;

-- Landlord (property OWNER) accepts or declines a quote. Accepting the service
-- fee requires accepting the dispute rule shown on screen.
create function public.decide_quote(p_quote_id uuid, p_accept boolean, p_dispute_terms_accepted boolean default false,
                                    p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_quote public.quotes%rowtype;
begin
  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found or not private.owns_property(private.job_property(v_quote.job_id)) then
    raise exception 'Only the landlord can approve prices' using errcode = '42501';
  end if;
  if v_quote.status <> 'submitted' then
    raise exception 'This quote has already been decided' using errcode = '23514';
  end if;

  if not p_accept then
    update public.quotes set status = 'declined', decided_by = (select auth.uid()), decided_at = now(),
                             decline_reason = left(p_reason, 500)
    where id = p_quote_id;
    update public.jobs set status = case when v_quote.kind = 'service_fee' then 'accepted' else 'service_fee_held' end::public.job_status
    where id = v_quote.job_id;
    return;
  end if;

  if v_quote.kind = 'service_fee' and not coalesce(p_dispute_terms_accepted, false) then
    raise exception 'Please read and accept how disputes are settled' using errcode = '23514';
  end if;

  update public.quotes
  set status = 'accepted', decided_by = (select auth.uid()), decided_at = now(),
      dispute_terms_version = case when v_quote.kind = 'service_fee' then 'dispute-rule-v1' end
  where id = p_quote_id;

  -- Placeholder payment: the PROVIDER holds the money, not Beyond DIY.
  insert into public.payments (job_id, quote_id, status, amount_pence)
  values (v_quote.job_id, p_quote_id,
          case when v_quote.kind = 'service_fee' then 'held' else 'awaiting_invoice' end::public.payment_status,
          v_quote.total_pence);

  update public.jobs
  set status = case when v_quote.kind = 'service_fee' then 'service_fee_held' else 'parts_accepted' end::public.job_status,
      commission_bps = coalesce(commission_bps, v_quote.commission_bps)
  where id = v_quote.job_id;

  -- Parts: if the supplier invoice is already uploaded, pay out straight away.
  if v_quote.kind = 'parts' and exists (select 1 from public.job_evidence e where e.job_id = v_quote.job_id and e.kind = 'supplier_invoice') then
    update public.payments
    set status = 'paid_out', tradesperson_share_pence = v_quote.subtotal_pence, platform_share_pence = v_quote.commission_pence
    where quote_id = p_quote_id;
  end if;
end $$;

-- After the visit and before the work: either side can settle by the standard rule.
create function public.settle_dispute(p_job_id uuid, p_reason text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
  v_quote public.quotes%rowtype;
  v_pay public.payments%rowtype;
  v_kept integer;
  v_trade integer;
  v_platform integer;
  v_dispute uuid;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not (private.owns_property(private.job_property(p_job_id)) or private.is_business_owner_on_job(p_job_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status not in ('service_fee_held', 'parts_quoted') then
    raise exception 'The standard rule applies only after the visit and before the work is agreed' using errcode = '23514';
  end if;

  select * into v_quote from public.quotes where job_id = p_job_id and kind = 'service_fee' and status = 'accepted';
  select * into v_pay from public.payments where quote_id = v_quote.id and status = 'held' for update;
  if v_pay.id is null then
    raise exception 'No held service fee found' using errcode = '23514';
  end if;

  v_kept     := private.pct_round(v_quote.subtotal_pence, private.setting('dispute_keep_bps'));
  v_platform := private.pct_round(v_kept, v_quote.commission_bps);
  v_trade    := v_kept - v_platform;

  insert into public.disputes (job_id, opened_by, reason, service_paid_pence, kept_pence, tradesperson_share_pence,
                               platform_share_pence, refunded_pence, rule_version)
  values (p_job_id, (select auth.uid()), trim(p_reason), v_pay.amount_pence, v_kept, v_trade, v_platform,
          v_pay.amount_pence - v_kept, 'dispute-rule-v1')
  returning id into v_dispute;

  update public.payments
  set status = 'partly_refunded', tradesperson_share_pence = v_trade, platform_share_pence = v_platform,
      refunded_pence = v_pay.amount_pence - v_kept
  where id = v_pay.id;
  update public.quotes set status = 'withdrawn' where job_id = p_job_id and kind = 'parts' and status = 'submitted';
  update public.jobs set status = 'settled_by_dispute_rule', closed_at = now() where id = p_job_id;
  return v_dispute;
end $$;

-- Tradesperson (or assigned worker) closes the job. Evidence rules are enforced here.
create function public.complete_job(p_job_id uuid, p_gas_safe_id_number text default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
  v_cat public.issue_categories%rowtype;
  v_strict boolean;
  missing text[] := '{}';
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not private.is_on_job(p_job_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status not in ('service_fee_held', 'parts_accepted') then
    raise exception 'The job cannot be closed at this stage' using errcode = '23514';
  end if;
  if exists (select 1 from public.payments pay join public.quotes q on q.id = pay.quote_id
             where q.job_id = p_job_id and pay.status = 'awaiting_invoice') then
    raise exception 'Upload the supplier invoice for the parts first' using errcode = '23514';
  end if;

  select c.* into v_cat from public.issue_categories c join public.issues i on i.category_code = c.code
  where i.id = v_job.issue_id;
  v_strict := v_cat.needs_certificate or v_job.required_trade in ('gas', 'electrical');

  if not exists (select 1 from public.job_evidence e where e.job_id = p_job_id and e.kind = 'before_photo') then
    missing := missing || 'a before photo'::text; end if;
  if not exists (select 1 from public.job_evidence e where e.job_id = p_job_id and e.kind = 'after_photo') then
    missing := missing || 'an after photo'::text; end if;
  if v_strict then
    if not exists (select 1 from public.job_evidence e where e.job_id = p_job_id and e.kind = 'part_photo' and e.batch_number is not null) then
      missing := missing || 'a part photo with its batch number'::text; end if;
    if not exists (select 1 from public.job_evidence e where e.job_id = p_job_id and e.kind = 'supplier_invoice') then
      missing := missing || 'the supplier invoice'::text; end if;
    if not exists (select 1 from public.job_evidence e where e.job_id = p_job_id and e.kind = 'certificate') then
      missing := missing || 'the certificate'::text; end if;
    if v_job.required_trade = 'gas' and (p_gas_safe_id_number is null or p_gas_safe_id_number !~ '^[0-9]{6,7}$') then
      missing := missing || 'the engineer''s Gas Safe ID number'::text; end if;
  end if;
  if array_length(missing, 1) > 0 then
    raise exception 'Before closing, add: %', array_to_string(missing, ', ') using errcode = '23514';
  end if;

  update public.jobs set status = 'closed', closed_at = now(),
                         gas_safe_id_number = case when v_job.required_trade = 'gas' then p_gas_safe_id_number end
  where id = p_job_id;
  -- Release the held service fee: tradesperson gets their full price; commission to Beyond DIY.
  update public.payments pay
  set status = 'released', tradesperson_share_pence = q.subtotal_pence, platform_share_pence = q.commission_pence
  from public.quotes q
  where pay.quote_id = q.id and q.job_id = p_job_id and q.kind = 'service_fee' and pay.status = 'held';
end $$;

-- Leave a review. Only after a completed, paid job. The subject is worked out from the job.
create function public.leave_review(p_job_id uuid, p_subject public.review_subject, p_rating integer, p_body text default null)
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
       where q.job_id = p_job_id and q.kind = 'service_fee' and pay.status = 'released') then
    raise exception 'Reviews are only possible after a completed, paid job' using errcode = '42501';
  end if;

  if p_subject = 'tradesperson' then
    -- Landlord side (owners) or the tenant who lives there.
    if not (private.owns_property(v_issue.property_id)
            or (v_issue.tenancy_id is not null and exists (select 1 from public.tenancies t
                 where t.id = v_issue.tenancy_id and t.tenant_profile_id = me))) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    v_subject_business := v_job.assigned_business_id;
  else
    if not private.is_business_owner_on_job(p_job_id) then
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

  insert into public.reviews (job_id, author_id, subject_kind, subject_profile_id, subject_business_id, rating, body)
  values (p_job_id, me, p_subject, v_subject_profile, v_subject_business, p_rating, nullif(trim(p_body), ''))
  returning id into v_review;
  return v_review;
exception when unique_violation then
  raise exception 'You have already reviewed this job' using errcode = '23505';
end $$;

-- Right of reply: the person (or business owner) being reviewed, once.
create function public.reply_to_review(p_review_id uuid, p_body text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_review public.reviews%rowtype;
begin
  select * into v_review from public.reviews where id = p_review_id;
  if not found or not (v_review.subject_profile_id = (select auth.uid())
                       or (v_review.subject_business_id is not null and private.owns_business(v_review.subject_business_id))) then
    raise exception 'Only the person reviewed can reply' using errcode = '42501';
  end if;
  insert into public.review_replies (review_id, author_id, body) values (p_review_id, (select auth.uid()), trim(p_body));
exception when unique_violation then
  raise exception 'You have already replied' using errcode = '23505';
end $$;

-- Report a review for moderation (admin decides in SQL, always recording a reason).
create function public.report_review(p_review_id uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.reviews r where r.id = p_review_id) then
    raise exception 'Review not found' using errcode = '42501';
  end if;
  -- The caller must be able to see the review.
  perform 1 from public.reviews r where r.id = p_review_id and (
    r.author_id = (select auth.uid()) or r.subject_profile_id = (select auth.uid())
    or (r.subject_business_id is not null and private.owns_business(r.subject_business_id))
    or (r.status = 'visible' and (r.subject_kind in ('tradesperson', 'landlord')
        or (r.subject_kind = 'tenant' and private.is_verified_trade_viewer()))));
  if not found then
    raise exception 'Review not found' using errcode = '42501';
  end if;
  insert into public.review_reports (review_id, reported_by, reason) values (p_review_id, (select auth.uid()), trim(p_reason))
  on conflict (review_id, reported_by) do nothing;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  -- Part 0.1
  public.property_hmo_check(uuid), public.create_tenant_invite(uuid), public.redeem_tenant_invite(text),
  public.invite_manager(uuid, text), public.respond_to_manager_invite(uuid, boolean), public.request_manager_link(text),
  public.decide_manager_request(uuid, boolean), public.revoke_manager(uuid),
  public.invite_worker(uuid, text, public.worker_added_via), public.respond_to_worker_invite(uuid, boolean),
  public.end_worker_link(uuid), public.my_pending_invites(), public.archive_property(uuid),
  public.enable_beyond_diy_management(uuid, boolean, boolean), public.disable_beyond_diy_management(uuid),
  -- Part 0.2
  public.report_issue(uuid, uuid, text, text, boolean), public.decide_issue(uuid, boolean, text, text),
  public.set_job_category(uuid, text), public.dispatch_tick(uuid), public.my_job_offers(),
  public.respond_to_offer(uuid, boolean, uuid), public.job_address(uuid), public.job_attendee(uuid),
  public.submit_quote(uuid, public.quote_kind, jsonb, integer),
  public.decide_quote(uuid, boolean, boolean, text), public.settle_dispute(uuid, text),
  public.complete_job(uuid, text), public.leave_review(uuid, public.review_subject, integer, text),
  public.reply_to_review(uuid, text), public.report_review(uuid, text)
to authenticated;

-- -----------------------------------------------------------------------------
-- 13. Private storage for job photos and evidence
--     Path: job-media/{issue_id}/{file}  or  job-media/{issue_id}/evidence/{file}
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('job-media', 'job-media', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

create policy "bd job media read" on storage.objects for select to authenticated
  using (bucket_id = 'job-media' and private.can_view_issue(private.try_uuid((storage.foldername(name))[1])));
create policy "bd job media upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'job-media' and private.can_view_issue(private.try_uuid((storage.foldername(name))[1])));

commit;
