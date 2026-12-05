-- =============================================================================
-- Beyond DIY - Part 11: plans, subscriptions, Agency plan and super admin
-- Run schema-part-11a.sql FIRST (on its own), then this file. Safe to run more than once.
--
-- What this adds
--   1. Plans with property limits, manager limits, features and an optional
--      price per extra property. Starter is free (1-2 properties).
--   2. Discounts for paying 3, 6 or 12 months upfront (5%, 10%, 20%).
--   3. Launch offers (free months on a plan, limited places).
--   4. The Agency plan for managers: GBP 1.50 per property, GBP 29 minimum.
--      A property is paid for by its landlord OR by an agency, never both.
--   5. Limits: a landlord can't add more properties or managers than their plan allows.
--   6. Super admin (account type 'admin', set in SQL only) can change every
--      price, limit, discount, offer and setting in the app. Every change is logged.
--   Existing subscribers keep the price they signed up at (it is stored on their
--   subscription) until they change plan. Payment itself is a placeholder for the demo.
-- =============================================================================

begin;

-- schema-part-11a.sql must have been run first (it adds the "agency" kind of plan).
do $check$
begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'plan_audience' and e.enumlabel = 'agency') then
    raise exception 'Run schema-part-11a.sql first, on its own. Then run this file again.';
  end if;
end $check$;

-- -----------------------------------------------------------------------------
-- 1. Plans: more details
-- -----------------------------------------------------------------------------
alter table public.plans
  add column if not exists description          text check (description is null or length(description) <= 300),
  add column if not exists features             text[] not null default '{}' check (cardinality(features) <= 8),
  add column if not exists manager_limit        integer check (manager_limit is null or manager_limit between 0 and 1000),   -- null = unlimited
  add column if not exists extra_property_pence integer check (extra_property_pence is null or extra_property_pence between 0 and 100000), -- per property above the limit; null = hard limit
  add column if not exists per_property_pence   integer check (per_property_pence is null or per_property_pence between 0 and 100000),   -- Agency plan
  add column if not exists min_monthly_pence    integer check (min_monthly_pence is null or min_monthly_pence between 0 and 10000000); -- Agency plan

-- Settings the limits use.
insert into public.app_settings (key, int_value, description) values
  ('plan_limits_enforced', 1, '1 = stop landlords adding more properties or managers than their plan allows. 0 = off.')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Discounts for paying upfront
-- -----------------------------------------------------------------------------
create table if not exists public.billing_discounts (
  billing_period public.billing_period primary key,
  months         integer not null check (months in (1, 3, 6, 12)),
  discount_bps   integer not null check (discount_bps between 0 and 5000),   -- 2000 = 20%
  updated_at     timestamptz not null default now(),
  check (billing_period <> 'monthly' or discount_bps = 0)
);
insert into public.billing_discounts (billing_period, months, discount_bps) values
  ('monthly', 1, 0), ('three_months', 3, 500), ('six_months', 6, 1000), ('annual', 12, 2000)
on conflict (billing_period) do nothing;

alter table public.billing_discounts enable row level security;
grant select on public.billing_discounts to anon, authenticated;
drop policy if exists discounts_read on public.billing_discounts;
create policy discounts_read on public.billing_discounts for select to anon, authenticated using (true);

-- -----------------------------------------------------------------------------
-- 3. Launch offers
-- -----------------------------------------------------------------------------
create table if not exists public.promotions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z0-9]{4,20}$'),
  name        text not null check (length(name) between 2 and 80),
  plan_id     uuid not null references public.plans (id),
  free_months integer not null check (free_months between 1 and 24),
  places      integer check (places is null or places between 1 and 100000),   -- null = no limit
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create table if not exists public.promotion_redemptions (
  promotion_id    uuid not null references public.promotions (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  redeemed_at     timestamptz not null default now(),
  primary key (promotion_id, organisation_id)
);
-- Offer codes are not readable by app users (they type them in); only functions use these tables.
alter table public.promotions enable row level security;
alter table public.promotion_redemptions enable row level security;

-- -----------------------------------------------------------------------------
-- 4. Subscriptions keep the price they were sold at
-- -----------------------------------------------------------------------------
alter table public.subscriptions
  add column if not exists price_pence_snapshot          integer check (price_pence_snapshot is null or price_pence_snapshot >= 0),   -- monthly price at sign-up
  add column if not exists months_snapshot               integer check (months_snapshot is null or months_snapshot in (1, 3, 6, 12)),
  add column if not exists discount_bps_snapshot         integer check (discount_bps_snapshot is null or discount_bps_snapshot between 0 and 5000),
  add column if not exists extra_property_pence_snapshot integer check (extra_property_pence_snapshot is null or extra_property_pence_snapshot >= 0),
  add column if not exists promotion_id                  uuid references public.promotions (id);

-- Agency subscriptions belong to a manager (not to a landlord's organisation).
create table if not exists public.agency_subscriptions (
  id                           uuid primary key default gen_random_uuid(),
  manager_profile_id           uuid not null references public.profiles (id) on delete cascade,
  plan_id                      uuid not null references public.plans (id),
  billing_period               public.billing_period not null,
  status                       public.subscription_status not null,
  per_property_pence_snapshot  integer not null check (per_property_pence_snapshot >= 0),
  min_monthly_pence_snapshot   integer not null check (min_monthly_pence_snapshot >= 0),
  discount_bps_snapshot        integer not null check (discount_bps_snapshot between 0 and 5000),
  months_snapshot              integer not null check (months_snapshot in (1, 3, 6, 12)),
  started_at                   timestamptz not null default now(),
  current_period_end           timestamptz,
  cancelled_at                 timestamptz,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now()
);
create unique index if not exists agency_one_live_per_manager on public.agency_subscriptions (manager_profile_id)
  where status in ('trialing', 'active', 'past_due');
alter table public.agency_subscriptions enable row level security;
grant select on public.agency_subscriptions to authenticated;
drop policy if exists agency_read_own on public.agency_subscriptions;
create policy agency_read_own on public.agency_subscriptions for select to authenticated
  using (manager_profile_id = (select auth.uid()));

-- Which manager links the agency pays for. Changed only through set_link_agency_pays().
alter table public.manager_links add column if not exists agency_pays boolean not null default false;

-- Timestamps and the audit log for every new table (and settings, which were not audited before).
drop trigger if exists touch_updated_at on public.billing_discounts;
create trigger touch_updated_at before update on public.billing_discounts for each row execute function private.touch_updated_at();
drop trigger if exists touch_updated_at on public.promotions;
create trigger touch_updated_at before update on public.promotions for each row execute function private.touch_updated_at();
drop trigger if exists touch_updated_at on public.agency_subscriptions;
create trigger touch_updated_at before update on public.agency_subscriptions for each row execute function private.touch_updated_at();
drop trigger if exists touch_updated_at on public.app_settings;
create trigger touch_updated_at before update on public.app_settings for each row execute function private.touch_updated_at();

drop trigger if exists audit on public.billing_discounts;
create trigger audit after insert or update or delete on public.billing_discounts for each row execute function private.audit_row('billing_period');
drop trigger if exists audit on public.promotions;
create trigger audit after insert or update or delete on public.promotions for each row execute function private.audit_row('id');
drop trigger if exists audit on public.promotion_redemptions;
create trigger audit after insert or update or delete on public.promotion_redemptions for each row execute function private.audit_row('promotion_id');
drop trigger if exists audit on public.agency_subscriptions;
create trigger audit after insert or update or delete on public.agency_subscriptions for each row execute function private.audit_row('id');
drop trigger if exists audit on public.app_settings;
create trigger audit after insert or update or delete on public.app_settings for each row execute function private.audit_row('key');

-- -----------------------------------------------------------------------------
-- 5. The plans (first run only moves the old demo plans across)
-- -----------------------------------------------------------------------------
do $plans$
declare v_first_run boolean;
begin
  v_first_run := exists (select 1 from public.plans where code = 'starter_plus' and is_active);

  insert into public.plans (code, name, audience, sort_order) values
    ('portfolio', 'Portfolio', 'landlord', 3),
    ('agency', 'Agency', 'agency', 20)
  on conflict (code) do nothing;

  if v_first_run then
    -- Old demo plans -> new plans. Demo data only; real customers did not exist yet.
    update public.subscriptions s set plan_id = (select id from public.plans where code = 'portfolio')
    where s.plan_id in (select id from public.plans where code in ('starter_plus', 'growth'));
    update public.plans set is_active = false where code = 'starter_plus';
  end if;

  -- name, description, features, property limit, extra property price, manager limit, order
  update public.plans p set
    name = v.name, description = v.description, features = v.features, property_max = v.pmax,
    property_min = null, extra_property_pence = v.extra, manager_limit = v.mgr, sort_order = v.sort,
    per_property_pence = v.per_prop, min_monthly_pence = v.min_monthly, is_bespoke = v.bespoke,
    commission_bps = null, is_active = true
  from (values
    ('starter',   'Starter',   'For landlords with 1 or 2 properties.',
       array['Report problems with photos', 'Video call before any quote', 'Verified tradespeople', 'Pay in the app', 'Property history', '1 manager'],
       2, null::int, 1, 1, null::int, null::int, false),
    ('growth',    'Growth',    'For small portfolios.',
       array['Everything in Starter', 'Up to 5 properties', 'Documents and certificates in one place', '1 manager'],
       5, null, 1, 2, null, null, false),
    ('portfolio', 'Portfolio', 'For growing portfolios with a manager or two.',
       array['Everything in Growth', 'Up to 15 properties', 'Up to 3 managers'],
       15, null, 3, 3, null, null, false),
    ('hmo_pro',   'HMO Pro',   'For HMO and larger landlords.',
       array['Everything in Portfolio', 'Up to 40 properties, then £1.50 each', 'Unlimited managers', 'HMO tools and room-by-room reporting'],
       40, 150, null, 4, null, null, false),
    ('enterprise', 'Custom',   'For 40+ properties or special needs. Talk to us.',
       array['Everything in HMO Pro', 'A price agreed with you'],
       null, null, null, 5, null, null, true),
    ('homeowner', 'Homeowner', 'For your own home.',
       array['Report problems with photos', 'Video call before any quote', 'Verified tradespeople', 'Pay in the app'],
       null, null, 0, 10, null, null, false),
    ('agency',    'Agency',    'For letting agents and managers with many landlords.',
       array['Your landlords use Beyond DIY free', '£1.50 per property a month', '£29 a month minimum'],
       null, null, null, 20, 150, 2900, false)
  ) as v(code, name, description, features, pmax, extra, mgr, sort, per_prop, min_monthly, bespoke)
  where p.code = v.code and (v_first_run or p.description is null);
  -- (After the first run, prices and limits belong to super admin: re-running this file never overwrites them.)

  insert into public.plan_prices (plan_id, billing_period, price_pence)
  select p.id, 'monthly', v.pence
  from (values ('starter', 0), ('growth', 999), ('portfolio', 2499), ('hmo_pro', 4999),
               ('enterprise', null::int), ('homeowner', 0), ('agency', 2900)) as v(code, pence)
  join public.plans p on p.code = v.code
  on conflict (plan_id, billing_period) do update set price_pence = excluded.price_pence
  where v_first_run or public.plan_prices.price_pence is null and excluded.price_pence is not null;

  -- Only monthly prices are stored; longer periods use the discounts table.
  delete from public.plan_prices where billing_period <> 'monthly';

  if v_first_run then
    -- Existing (demo) subscriptions take the new plan's price and the default commission.
    update public.subscriptions s set
      price_pence_snapshot = pp.price_pence, months_snapshot = 1, discount_bps_snapshot = 0,
      extra_property_pence_snapshot = p.extra_property_pence, commission_bps_snapshot = null, billing_period = 'monthly'
    from public.plans p join public.plan_prices pp on pp.plan_id = p.id and pp.billing_period = 'monthly'
    where s.plan_id = p.id and s.status in ('trialing', 'active', 'past_due');

    -- A demo launch offer: first 100 Belfast landlords get Growth free for 6 months.
    insert into public.promotions (code, name, plan_id, free_months, places)
    select 'BELFAST100', 'Belfast launch: Growth free for 6 months', id, 6, 100 from public.plans where code = 'growth'
    on conflict (code) do nothing;
  end if;
end $plans$;

-- -----------------------------------------------------------------------------
-- 6. Helpers
-- -----------------------------------------------------------------------------
create or replace function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.account_type = 'admin' from public.profiles p where p.id = (select auth.uid())), false)
$$;

-- The plan an organisation is on: its live subscription, or the free default.
create or replace function private.org_plan_id(p_org uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.plan_id from public.subscriptions s
     where s.organisation_id = p_org and s.status in ('trialing', 'active', 'past_due') limit 1),
    (select p.id from public.plans p join public.organisations o on o.id = p_org
     where p.code = case when o.kind = 'homeowner' then 'homeowner' else 'starter' end)
  )
$$;

create or replace function private.agency_live(p_manager uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.agency_subscriptions a
                 where a.manager_profile_id = p_manager and a.status in ('trialing', 'active', 'past_due'))
$$;

-- True when an agency pays for this property (so its landlord's plan doesn't count it).
create or replace function private.property_agency_paid(p_property uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.manager_property_assignments a
    join public.manager_links l on l.id = a.manager_link_id
    where a.property_id = p_property and l.status = 'active' and l.agency_pays
      and private.agency_live(l.manager_profile_id))
$$;

create or replace function private.org_counted_properties(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.properties p
  where p.organisation_id = p_org and p.deleted_at is null and not private.property_agency_paid(p.id)
$$;

create or replace function private.org_manager_count(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.manager_links l where l.organisation_id = p_org and l.status in ('invited', 'active')
$$;

-- Price for a number of months after a discount, rounded to the penny (half up).
create or replace function private.period_total(p_monthly_pence integer, p_months integer, p_discount_bps integer) returns integer
language sql immutable set search_path = '' as $$
  select private.pct_round(p_monthly_pence::bigint * p_months, 10000 - p_discount_bps)
$$;

-- -----------------------------------------------------------------------------
-- 7. Limits
-- -----------------------------------------------------------------------------
create or replace function private.check_property_plan_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan public.plans;
begin
  if coalesce(private.setting('plan_limits_enforced'), 1) = 0 then return new; end if;
  select * into v_plan from public.plans where id = private.org_plan_id(new.organisation_id);
  if v_plan.id is null or v_plan.property_max is null or v_plan.extra_property_pence is not null then return new; end if;
  if private.org_counted_properties(new.organisation_id) >= v_plan.property_max then
    raise exception using errcode = 'P0001',
      message = format('You''ve reached your plan''s limit of %s %s. Choose a bigger plan on the Plan page to add more.',
                       v_plan.property_max, case when v_plan.property_max = 1 then 'property' else 'properties' end);
  end if;
  return new;
end $$;
drop trigger if exists check_property_plan_limit on public.properties;
create trigger check_property_plan_limit before insert on public.properties
  for each row execute function private.check_property_plan_limit();

create or replace function private.check_manager_plan_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan public.plans;
begin
  if coalesce(private.setting('plan_limits_enforced'), 1) = 0 then return new; end if;
  if new.status not in ('invited', 'active') then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('invited', 'active') then return new; end if;   -- invite accepted: already counted
  select * into v_plan from public.plans where id = private.org_plan_id(new.organisation_id);
  if v_plan.id is null or v_plan.manager_limit is null then return new; end if;
  if private.org_manager_count(new.organisation_id) >= v_plan.manager_limit then
    raise exception using errcode = 'P0001',
      message = format('You''ve reached your plan''s limit of %s %s. Choose a bigger plan on the Plan page to add more.',
                       v_plan.manager_limit, case when v_plan.manager_limit = 1 then 'manager' else 'managers' end);
  end if;
  return new;
end $$;
drop trigger if exists check_manager_plan_limit on public.manager_links;
create trigger check_manager_plan_limit before insert or update of status on public.manager_links
  for each row execute function private.check_manager_plan_limit();

-- -----------------------------------------------------------------------------
-- 8. Plans for everyone (pricing page) and for landlords
-- -----------------------------------------------------------------------------
create or replace function public.plan_catalogue()
returns table (code text, name text, audience text, description text, features text[], monthly_pence integer,
               property_max integer, extra_property_pence integer, manager_limit integer,
               per_property_pence integer, min_monthly_pence integer, is_bespoke boolean, sort_order integer)
language sql stable security definer set search_path = '' as $$
  select p.code, p.name, p.audience::text, p.description, p.features, pp.price_pence,
         p.property_max, p.extra_property_pence, p.manager_limit, p.per_property_pence, p.min_monthly_pence,
         p.is_bespoke, p.sort_order
  from public.plans p
  left join public.plan_prices pp on pp.plan_id = p.id and pp.billing_period = 'monthly'
  where p.is_active
  order by p.sort_order, p.name
$$;

-- The signed-in owner's plan and how much of it they use.
create or replace function public.my_plan()
returns table (plan_code text, plan_name text, status text, billing_period text, months integer,
               monthly_pence integer, discount_bps integer, period_total_pence integer, current_period_end timestamptz,
               properties_used integer, property_max integer, extra_property_pence integer, extra_properties integer,
               agency_paid_properties integer, managers_used integer, manager_limit integer,
               on_offer boolean, is_lead boolean, kind text)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_lead boolean; v_kind text; v_sub public.subscriptions; v_plan public.plans;
        v_monthly integer; v_used integer; v_total_props integer; v_extra integer;
begin
  select m.organisation_id, m.is_lead, o.kind::text into v_org, v_lead, v_kind
  from public.organisation_members m join public.organisations o on o.id = m.organisation_id
  where m.profile_id = (select auth.uid()) order by m.is_lead desc limit 1;
  if v_org is null then raise exception using errcode = '42501', message = 'Not allowed'; end if;

  select * into v_sub from public.subscriptions s
  where s.organisation_id = v_org and s.status in ('trialing', 'active', 'past_due') limit 1;
  select * into v_plan from public.plans where id = private.org_plan_id(v_org);
  v_monthly := coalesce(v_sub.price_pence_snapshot,
                        (select pp.price_pence from public.plan_prices pp where pp.plan_id = v_plan.id and pp.billing_period = 'monthly'), 0);
  v_used := private.org_counted_properties(v_org);
  select count(*)::int into v_total_props from public.properties p where p.organisation_id = v_org and p.deleted_at is null;
  v_extra := case when v_plan.property_max is not null and coalesce(v_sub.extra_property_pence_snapshot, v_plan.extra_property_pence) is not null
                  then greatest(v_used - v_plan.property_max, 0) else 0 end;

  return query select
    v_plan.code, v_plan.name, coalesce(v_sub.status::text, 'active'), coalesce(v_sub.billing_period::text, 'monthly'),
    coalesce(v_sub.months_snapshot, 1), v_monthly, coalesce(v_sub.discount_bps_snapshot, 0),
    case when v_sub.status = 'trialing' then 0
         else private.period_total(v_monthly + v_extra * coalesce(v_sub.extra_property_pence_snapshot, v_plan.extra_property_pence, 0),
                                   coalesce(v_sub.months_snapshot, 1), coalesce(v_sub.discount_bps_snapshot, 0)) end,
    v_sub.current_period_end, v_used, v_plan.property_max,
    coalesce(v_sub.extra_property_pence_snapshot, v_plan.extra_property_pence), v_extra,
    v_total_props - v_used, private.org_manager_count(v_org), v_plan.manager_limit,
    coalesce(v_sub.status = 'trialing' and v_sub.promotion_id is not null, false), v_lead, v_kind;
end $$;

-- Lead owner chooses a plan (payment is a placeholder in the demo).
create or replace function public.choose_plan(p_plan_code text, p_period public.billing_period, p_offer_code text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_kind text; v_plan public.plans; v_price integer; v_months integer; v_disc integer;
        v_props integer; v_mgrs integer; v_promo public.promotions; v_period public.billing_period := p_period;
        v_sub uuid; v_code text := upper(nullif(trim(coalesce(p_offer_code, '')), ''));
begin
  if (select auth.uid()) is null then raise exception using errcode = '42501', message = 'Not allowed'; end if;
  select m.organisation_id, o.kind::text into v_org, v_kind
  from public.organisation_members m join public.organisations o on o.id = m.organisation_id
  where m.profile_id = (select auth.uid()) and m.is_lead limit 1;
  if v_org is null then raise exception using errcode = '42501', message = 'Only the lead owner can change the plan'; end if;

  select * into v_plan from public.plans where code = lower(trim(coalesce(p_plan_code, ''))) and is_active and not is_bespoke;
  if v_plan.id is null or v_plan.audience::text <> (case when v_kind = 'homeowner' then 'homeowner' else 'landlord' end) then
    raise exception using errcode = 'P0001', message = 'That plan isn''t available for your account';
  end if;
  select pp.price_pence into v_price from public.plan_prices pp where pp.plan_id = v_plan.id and pp.billing_period = 'monthly';
  if v_price is null then raise exception using errcode = 'P0001', message = 'That plan isn''t available for your account'; end if;
  if v_price = 0 then v_period := 'monthly'; end if;   -- free plans have no billing period
  select d.months, d.discount_bps into v_months, v_disc from public.billing_discounts d where d.billing_period = v_period;
  if v_months is null then raise exception using errcode = 'P0001', message = 'Choose how often to pay'; end if;

  v_props := private.org_counted_properties(v_org);
  if v_plan.property_max is not null and v_plan.extra_property_pence is null and v_props > v_plan.property_max then
    raise exception using errcode = 'P0001', message = format('Too many properties for this plan: you have %s, and %s includes up to %s.', v_props, v_plan.name, v_plan.property_max);
  end if;
  v_mgrs := private.org_manager_count(v_org);
  if v_plan.manager_limit is not null and v_mgrs > v_plan.manager_limit then
    raise exception using errcode = 'P0001', message = format('Too many managers for this plan: you have %s, and %s allows %s. Remove a manager first.', v_mgrs, v_plan.name, v_plan.manager_limit);
  end if;

  if v_code is not null then
    select * into v_promo from public.promotions where code = v_code for update;
    if v_promo.id is null or not v_promo.is_active or now() < v_promo.starts_at
       or (v_promo.ends_at is not null and now() > v_promo.ends_at) or v_promo.plan_id <> v_plan.id then
      raise exception using errcode = 'P0001', message = 'That offer code isn''t valid for this plan';
    end if;
    if exists (select 1 from public.promotion_redemptions r where r.promotion_id = v_promo.id and r.organisation_id = v_org) then
      raise exception using errcode = 'P0001', message = 'You have already used this offer';
    end if;
    if v_promo.places is not null and (select count(*) from public.promotion_redemptions r where r.promotion_id = v_promo.id) >= v_promo.places then
      raise exception using errcode = 'P0001', message = 'Sorry, that offer is fully taken';
    end if;
  end if;

  update public.subscriptions set status = 'cancelled', cancelled_at = now()
  where organisation_id = v_org and status in ('trialing', 'active', 'past_due');

  insert into public.subscriptions (organisation_id, plan_id, billing_period, status, commission_bps_snapshot, current_period_end,
                                    price_pence_snapshot, months_snapshot, discount_bps_snapshot, extra_property_pence_snapshot, promotion_id)
  values (v_org, v_plan.id, v_period,
          case when v_promo.id is not null then 'trialing'::public.subscription_status else 'active'::public.subscription_status end,
          v_plan.commission_bps,
          case when v_promo.id is not null then now() + make_interval(months => v_promo.free_months)
               when v_price = 0 then null
               else now() + make_interval(months => v_months) end,
          v_price, v_months, v_disc, v_plan.extra_property_pence, v_promo.id)
  returning id into v_sub;

  if v_promo.id is not null then
    insert into public.promotion_redemptions (promotion_id, organisation_id) values (v_promo.id, v_org);
  end if;
  return v_sub;
end $$;

-- -----------------------------------------------------------------------------
-- 9. Agency plan (managers)
-- -----------------------------------------------------------------------------
create or replace function public.my_agency()
returns table (status text, billing_period text, months integer, per_property_pence integer, min_monthly_pence integer,
               discount_bps integer, properties_covered integer, monthly_pence integer, period_total_pence integer,
               current_period_end timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_sub public.agency_subscriptions; v_plan public.plans; v_count integer; v_monthly integer;
        v_per integer; v_min integer;
begin
  if private.current_account_type() is distinct from 'manager' then
    raise exception using errcode = '42501', message = 'Only manager accounts can do this';
  end if;
  select * into v_sub from public.agency_subscriptions a
  where a.manager_profile_id = (select auth.uid()) and a.status in ('trialing', 'active', 'past_due') limit 1;
  select * into v_plan from public.plans where code = 'agency';
  select count(distinct a.property_id)::int into v_count
  from public.manager_links l join public.manager_property_assignments a on a.manager_link_id = l.id
  join public.properties p on p.id = a.property_id and p.deleted_at is null
  where l.manager_profile_id = (select auth.uid()) and l.status = 'active' and (l.agency_pays or v_sub.id is null);
  -- (Without a plan, the count shows what the agency WOULD pay for all its properties.)
  v_per := coalesce(v_sub.per_property_pence_snapshot, v_plan.per_property_pence, 0);
  v_min := coalesce(v_sub.min_monthly_pence_snapshot, v_plan.min_monthly_pence, 0);
  v_monthly := greatest(v_min, v_per * v_count);
  return query select coalesce(v_sub.status::text, 'none'), coalesce(v_sub.billing_period::text, 'monthly'),
    coalesce(v_sub.months_snapshot, 1), v_per, v_min, coalesce(v_sub.discount_bps_snapshot, 0), v_count, v_monthly,
    private.period_total(v_monthly, coalesce(v_sub.months_snapshot, 1), coalesce(v_sub.discount_bps_snapshot, 0)),
    v_sub.current_period_end;
end $$;

create or replace function public.choose_agency_plan(p_period public.billing_period) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_plan public.plans; v_months integer; v_disc integer; v_id uuid;
begin
  if private.current_account_type() is distinct from 'manager' then
    raise exception using errcode = '42501', message = 'Only manager accounts can do this';
  end if;
  select * into v_plan from public.plans where code = 'agency' and is_active;
  if v_plan.id is null or v_plan.per_property_pence is null then
    raise exception using errcode = 'P0001', message = 'The Agency plan isn''t available right now';
  end if;
  select d.months, d.discount_bps into v_months, v_disc from public.billing_discounts d where d.billing_period = p_period;
  if v_months is null then raise exception using errcode = 'P0001', message = 'Choose how often to pay'; end if;

  update public.agency_subscriptions set status = 'cancelled', cancelled_at = now()
  where manager_profile_id = (select auth.uid()) and status in ('trialing', 'active', 'past_due');
  insert into public.agency_subscriptions (manager_profile_id, plan_id, billing_period, status, per_property_pence_snapshot,
                                           min_monthly_pence_snapshot, discount_bps_snapshot, months_snapshot, current_period_end)
  values ((select auth.uid()), v_plan.id, p_period, 'active', v_plan.per_property_pence, coalesce(v_plan.min_monthly_pence, 0),
          v_disc, v_months, now() + make_interval(months => v_months))
  returning id into v_id;
  -- Start by covering every landlord the manager actively works for.
  update public.manager_links set agency_pays = true
  where manager_profile_id = (select auth.uid()) and status = 'active';
  return v_id;
end $$;

create or replace function public.cancel_agency_plan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.current_account_type() is distinct from 'manager' then
    raise exception using errcode = '42501', message = 'Only manager accounts can do this';
  end if;
  update public.agency_subscriptions set status = 'cancelled', cancelled_at = now()
  where manager_profile_id = (select auth.uid()) and status in ('trialing', 'active', 'past_due');
  update public.manager_links set agency_pays = false where manager_profile_id = (select auth.uid());
end $$;

-- Manager chooses whether their agency pays for one landlord's properties.
create or replace function public.set_link_agency_pays(p_link_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_link public.manager_links;
begin
  select * into v_link from public.manager_links where id = p_link_id;
  if v_link.id is null or not coalesce(v_link.manager_profile_id = (select auth.uid()), false) or v_link.status <> 'active' then
    raise exception using errcode = '42501', message = 'Not allowed';
  end if;
  if coalesce(p_on, false) and not private.agency_live((select auth.uid())) then
    raise exception using errcode = 'P0001', message = 'Start the Agency plan first';
  end if;
  update public.manager_links set agency_pays = coalesce(p_on, false) where id = p_link_id;
end $$;

-- An agency stops paying when the manager leaves or is removed.
create or replace function private.clear_agency_pays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'active' then new.agency_pays := false; end if;
  return new;
end $$;
drop trigger if exists clear_agency_pays on public.manager_links;
create trigger clear_agency_pays before update of status on public.manager_links
  for each row execute function private.clear_agency_pays();

-- Landlords see which of their managers' agencies pay for them (part of the team list).
create or replace function public.org_agency_links()
returns table (link_id uuid, agency_pays boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, l.agency_pays and private.agency_live(l.manager_profile_id)
  from public.manager_links l
  where private.is_org_owner(l.organisation_id) and l.status = 'active'
$$;

-- -----------------------------------------------------------------------------
-- 10. Super admin
-- -----------------------------------------------------------------------------
create or replace function private.require_super_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_super_admin() then raise exception using errcode = '42501', message = 'Not allowed'; end if;
end $$;

create or replace function public.admin_plans()
returns table (code text, name text, audience text, description text, features text[], monthly_pence integer,
               property_max integer, extra_property_pence integer, manager_limit integer, commission_bps integer,
               per_property_pence integer, min_monthly_pence integer, is_active boolean, is_bespoke boolean,
               sort_order integer, subscribers integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  return query
  select p.code, p.name, p.audience::text, p.description, p.features, pp.price_pence, p.property_max, p.extra_property_pence,
         p.manager_limit, p.commission_bps, p.per_property_pence, p.min_monthly_pence, p.is_active, p.is_bespoke, p.sort_order,
         (case when p.audience = 'agency'
               then (select count(*) from public.agency_subscriptions a where a.plan_id = p.id and a.status in ('trialing', 'active', 'past_due'))
               else (select count(*) from public.subscriptions s where s.plan_id = p.id and s.status in ('trialing', 'active', 'past_due')) end)::int
  from public.plans p
  left join public.plan_prices pp on pp.plan_id = p.id and pp.billing_period = 'monthly'
  order by p.sort_order, p.name;
end $$;

create or replace function public.admin_save_plan(
  p_code text, p_name text, p_audience text, p_description text, p_features text[], p_monthly_pence integer,
  p_property_max integer, p_extra_property_pence integer, p_manager_limit integer, p_commission_bps integer,
  p_per_property_pence integer, p_min_monthly_pence integer, p_is_active boolean, p_sort_order integer)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text := lower(trim(coalesce(p_code, ''))); v_features text[]; v_existing public.plans;
begin
  perform private.require_super_admin();
  if v_code !~ '^[a-z0-9_]{2,40}$' then raise exception using errcode = 'P0001', message = 'Plan code: 2 to 40 small letters, numbers or _'; end if;
  if length(trim(coalesce(p_name, ''))) not between 2 and 40 then raise exception using errcode = 'P0001', message = 'Plan name: 2 to 40 characters'; end if;
  if p_description is not null and length(p_description) > 300 then raise exception using errcode = 'P0001', message = 'Description: up to 300 characters'; end if;
  select coalesce(array_agg(trim(f)) filter (where length(trim(f)) > 0), '{}') into v_features from unnest(coalesce(p_features, '{}')) f;
  if cardinality(v_features) > 8 or exists (select 1 from unnest(v_features) f where length(f) > 80) then
    raise exception using errcode = 'P0001', message = 'Features: up to 8, each up to 80 characters';
  end if;
  if p_monthly_pence is not null and p_monthly_pence not between 0 and 1000000 then raise exception using errcode = 'P0001', message = 'Price: between £0 and £10,000 a month'; end if;
  if p_property_max is not null and p_property_max not between 1 and 100000 then raise exception using errcode = 'P0001', message = 'Property limit: 1 or more, or blank for no limit'; end if;
  if p_extra_property_pence is not null and p_extra_property_pence not between 0 and 100000 then raise exception using errcode = 'P0001', message = 'Extra property price: up to £1,000'; end if;
  if p_manager_limit is not null and p_manager_limit not between 0 and 1000 then raise exception using errcode = 'P0001', message = 'Manager limit: 0 to 1000, or blank for unlimited'; end if;
  if p_commission_bps is not null and p_commission_bps not between 0 and 2000 then raise exception using errcode = 'P0001', message = 'Commission: 0% to 20%, or blank for the default'; end if;
  if p_per_property_pence is not null and p_per_property_pence not between 0 and 100000 then raise exception using errcode = 'P0001', message = 'Price per property: up to £1,000'; end if;
  if p_min_monthly_pence is not null and p_min_monthly_pence not between 0 and 10000000 then raise exception using errcode = 'P0001', message = 'Minimum: up to £100,000'; end if;

  select * into v_existing from public.plans where code = v_code;
  if v_existing.id is not null and v_code in ('starter', 'homeowner') and not coalesce(p_is_active, true) then
    raise exception using errcode = 'P0001', message = 'Starter and Homeowner are the free default plans and can''t be switched off';
  end if;

  if v_existing.id is null then
    if p_audience not in ('landlord', 'homeowner', 'agency') then raise exception using errcode = 'P0001', message = 'Choose who the plan is for'; end if;
    insert into public.plans (code, name, audience, description, features, property_max, extra_property_pence, manager_limit,
                              commission_bps, per_property_pence, min_monthly_pence, is_active, sort_order)
    values (v_code, trim(p_name), p_audience::public.plan_audience, nullif(trim(p_description), ''), v_features, p_property_max,
            p_extra_property_pence, p_manager_limit, p_commission_bps, p_per_property_pence, p_min_monthly_pence,
            coalesce(p_is_active, true), coalesce(p_sort_order, 50))
    returning id into v_id;
  else
    update public.plans set name = trim(p_name), description = nullif(trim(p_description), ''), features = v_features,
      property_max = p_property_max, extra_property_pence = p_extra_property_pence, manager_limit = p_manager_limit,
      commission_bps = p_commission_bps, per_property_pence = p_per_property_pence, min_monthly_pence = p_min_monthly_pence,
      is_active = coalesce(p_is_active, is_active), sort_order = coalesce(p_sort_order, sort_order)
    where id = v_existing.id returning id into v_id;
  end if;

  insert into public.plan_prices (plan_id, billing_period, price_pence) values (v_id, 'monthly', p_monthly_pence)
  on conflict (plan_id, billing_period) do update set price_pence = excluded.price_pence, updated_at = now();
  -- Existing subscribers keep the price stored on their subscription; this price applies to new sign-ups.
  return v_id;
end $$;

create or replace function public.admin_set_discount(p_period public.billing_period, p_discount_bps integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  if p_period = 'monthly' then raise exception using errcode = 'P0001', message = 'Monthly has no discount'; end if;
  if p_discount_bps is null or p_discount_bps not between 0 and 5000 then
    raise exception using errcode = 'P0001', message = 'Discount: 0% to 50%';
  end if;
  update public.billing_discounts set discount_bps = p_discount_bps where billing_period = p_period;
end $$;

create or replace function public.admin_promotions()
returns table (id uuid, code text, name text, plan_code text, free_months integer, places integer, used integer,
               starts_at timestamptz, ends_at timestamptz, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  return query
  select o.id, o.code, o.name, p.code, o.free_months, o.places,
         (select count(*)::int from public.promotion_redemptions r where r.promotion_id = o.id), o.starts_at, o.ends_at, o.is_active
  from public.promotions o join public.plans p on p.id = o.plan_id
  order by o.created_at desc;
end $$;

create or replace function public.admin_save_promotion(
  p_id uuid, p_code text, p_name text, p_plan_code text, p_free_months integer, p_places integer,
  p_ends_at timestamptz, p_is_active boolean)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid; v_id uuid; v_code text := upper(trim(coalesce(p_code, '')));
begin
  perform private.require_super_admin();
  if v_code !~ '^[A-Z0-9]{4,20}$' then raise exception using errcode = 'P0001', message = 'Offer code: 4 to 20 letters or numbers'; end if;
  if length(trim(coalesce(p_name, ''))) not between 2 and 80 then raise exception using errcode = 'P0001', message = 'Offer name: 2 to 80 characters'; end if;
  select id into v_plan from public.plans where code = lower(trim(coalesce(p_plan_code, ''))) and audience <> 'agency';
  if v_plan is null then raise exception using errcode = 'P0001', message = 'Choose a landlord or homeowner plan'; end if;
  if p_free_months is null or p_free_months not between 1 and 24 then raise exception using errcode = 'P0001', message = 'Free months: 1 to 24'; end if;
  if p_places is not null and p_places not between 1 and 100000 then raise exception using errcode = 'P0001', message = 'Places: 1 or more, or blank for no limit'; end if;
  if p_ends_at is not null and p_ends_at <= now() then raise exception using errcode = 'P0001', message = 'The end date must be in the future'; end if;

  if p_id is null then
    insert into public.promotions (code, name, plan_id, free_months, places, ends_at, is_active)
    values (v_code, trim(p_name), v_plan, p_free_months, p_places, p_ends_at, coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.promotions set code = v_code, name = trim(p_name), plan_id = v_plan, free_months = p_free_months,
      places = p_places, ends_at = p_ends_at, is_active = coalesce(p_is_active, is_active)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception using errcode = 'P0001', message = 'Offer not found'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'That offer code is already used';
end $$;

create or replace function public.admin_settings()
returns table (key text, int_value integer, description text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  return query select s.key, s.int_value, s.description, s.updated_at from public.app_settings s order by s.key;
end $$;

create or replace function public.admin_set_setting(p_key text, p_value integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  if p_value is null or p_value not between 0 and 10000000 then raise exception using errcode = 'P0001', message = 'Enter a whole number from 0'; end if;
  if p_key like '%\_bps' and p_value > 10000 then raise exception using errcode = 'P0001', message = 'Percentages are in basis points: 10000 = 100%'; end if;
  if p_key in ('plan_limits_enforced', 'video_triage_required') and p_value > 1 then raise exception using errcode = 'P0001', message = 'Use 1 for on or 0 for off'; end if;
  update public.app_settings set int_value = p_value where key = p_key;
  if not found then raise exception using errcode = 'P0001', message = 'Setting not found'; end if;
end $$;

-- What super admin changed (prices, limits, discounts, offers, settings), newest first.
create or replace function public.admin_change_log(p_limit integer default 50)
returns table (changed_at timestamptz, changed_by text, action text, what text, item text, fields text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  return query
  select a.happened_at, coalesce(p.full_name, 'SQL editor'), a.action, a.table_name, a.row_id,
         array(select k from jsonb_object_keys(coalesce(a.new_data, a.old_data)) k
               where k not in ('updated_at', 'created_at') and (a.old_data -> k) is distinct from (a.new_data -> k)
               order by k)
  from private.audit_log a left join public.profiles p on p.id = a.actor_id
  where a.table_name in ('plans', 'plan_prices', 'billing_discounts', 'promotions', 'app_settings', 'feature_flags')
  order by a.happened_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_overview()
returns table (organisations integer, paying integer, on_offer integer, agencies integer, monthly_revenue_pence bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super_admin();
  return query select
    (select count(*)::int from public.organisations),
    (select count(*)::int from public.subscriptions s where s.status = 'active' and coalesce(s.price_pence_snapshot, 0) > 0),
    (select count(*)::int from public.subscriptions s where s.status = 'trialing'),
    (select count(*)::int from public.agency_subscriptions a where a.status in ('trialing', 'active', 'past_due')),
    -- Rough monthly figure: each active subscription's monthly price after its discount (extras and agencies not included).
    (select coalesce(sum(private.pct_round(s.price_pence_snapshot::bigint, 10000 - coalesce(s.discount_bps_snapshot, 0))), 0)
     from public.subscriptions s where s.status = 'active' and s.price_pence_snapshot is not null)::bigint;
end $$;

-- -----------------------------------------------------------------------------
-- 11. Permissions
-- -----------------------------------------------------------------------------
revoke all on function private.is_super_admin(), private.org_plan_id(uuid), private.agency_live(uuid),
  private.property_agency_paid(uuid), private.org_counted_properties(uuid), private.org_manager_count(uuid),
  private.require_super_admin() from public, anon, authenticated;

revoke all on function public.plan_catalogue(), public.my_plan(), public.choose_plan(text, public.billing_period, text),
  public.my_agency(), public.choose_agency_plan(public.billing_period), public.cancel_agency_plan(),
  public.set_link_agency_pays(uuid, boolean), public.org_agency_links(), public.admin_plans(),
  public.admin_save_plan(text, text, text, text, text[], integer, integer, integer, integer, integer, integer, integer, boolean, integer),
  public.admin_set_discount(public.billing_period, integer), public.admin_promotions(),
  public.admin_save_promotion(uuid, text, text, text, integer, integer, timestamptz, boolean),
  public.admin_settings(), public.admin_set_setting(text, integer), public.admin_change_log(integer), public.admin_overview()
  from public, anon;

grant execute on function public.plan_catalogue() to anon, authenticated;
grant execute on function public.my_plan(), public.choose_plan(text, public.billing_period, text),
  public.my_agency(), public.choose_agency_plan(public.billing_period), public.cancel_agency_plan(),
  public.set_link_agency_pays(uuid, boolean), public.org_agency_links(), public.admin_plans(),
  public.admin_save_plan(text, text, text, text, text[], integer, integer, integer, integer, integer, integer, integer, boolean, integer),
  public.admin_set_discount(public.billing_period, integer), public.admin_promotions(),
  public.admin_save_promotion(uuid, text, text, text, integer, integer, timestamptz, boolean),
  public.admin_settings(), public.admin_set_setting(text, integer), public.admin_change_log(integer), public.admin_overview()
  to authenticated;

commit;

-- Quick check: the plans and their monthly prices.
select code, name, monthly_pence, property_max, manager_limit from public.plan_catalogue();
