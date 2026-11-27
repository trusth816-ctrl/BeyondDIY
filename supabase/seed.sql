-- =============================================================================
-- Beyond DIY - DEMO DATA (dummy people and Belfast-style addresses only)
-- Run after schema.sql. All emails use @example.com (a reserved demo domain).
--
-- BEFORE RUNNING: change the demo password on the line marked CHANGE ME.
-- Every demo account below uses that password. Store it in your password manager.
-- =============================================================================

begin;

do $$
declare
  demo_password constant text := 'CHANGE-ME-before-running-2026';   -- <== CHANGE ME (12+ characters)
  u record;
begin
  if demo_password like 'CHANGE-ME%' or length(demo_password) < 12 then
    raise exception 'Edit seed.sql first: set your own demo password (12+ characters) on the CHANGE ME line';
  end if;

  for u in select * from (values
    ('00000000-0000-4000-a000-000000000001'::uuid, 'aoife.owner@example.com',    'Aoife Kerr',        'owner',        true),
    ('00000000-0000-4000-a000-000000000002'::uuid, 'ciaran.owner@example.com',   'Ciaran Boyd',       'owner',        false),
    ('00000000-0000-4000-a000-000000000003'::uuid, 'niamh.manager@example.com',  'Niamh Quinn',       'manager',      false),
    ('00000000-0000-4000-a000-000000000004'::uuid, 'sean.tenant@example.com',    'Sean Doherty',      'tenant',       false),
    ('00000000-0000-4000-a000-000000000005'::uuid, 'erin.tenant@example.com',    'Erin Walsh',        'tenant',       false),
    ('00000000-0000-4000-a000-000000000006'::uuid, 'tomas.tenant@example.com',   'Tomas Kowalski',    'tenant',       false),
    ('00000000-0000-4000-a000-000000000007'::uuid, 'declan.trade@example.com',   'Declan Moore',      'tradesperson', false),
    ('00000000-0000-4000-a000-000000000008'::uuid, 'orla.trade@example.com',     'Orla Hughes',       'tradesperson', false),
    ('00000000-0000-4000-a000-000000000009'::uuid, 'ruairi.worker@example.com',  'Ruairi Byrne',      'worker',       false),
    ('00000000-0000-4000-a000-000000000010'::uuid, 'grainne.home@example.com',   'Grainne Lynch',     'homeowner',    false),
    ('00000000-0000-4000-a000-000000000011'::uuid, 'beth.team@example.com',      'Beth Ferguson',     'owner',        false),
    ('00000000-0000-4000-a000-000000000012'::uuid, 'new.tenant@example.com',     'Mairead Kelly',     'tenant',       false)
  ) as t(id, email, full_name, account_type, hmo) loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt(demo_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('full_name', u.full_name, 'account_type', u.account_type, 'wants_hmo_tools', u.hmo::text,
                         'confirmed_adult', 'true', 'privacy_notice_version', 'draft-2026-11', 'terms_version', 'draft-2026-11'),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());
  end loop;
end $$;

-- Beth is a Beyond DIY team member. Team members can only be created by admin,
-- so she signed up as an owner and admin changes her type here. Remove the
-- empty organisation the sign-up created for her.
delete from public.organisations where created_by = '00000000-0000-4000-a000-000000000011';
update public.profiles set account_type = 'team_member' where id = '00000000-0000-4000-a000-000000000011';

-- Readable names for the organisations the sign-up trigger created.
update public.organisations set name = 'Kerr Lettings' where created_by = '00000000-0000-4000-a000-000000000001';
update public.organisations set name = 'Boyd Property' where created_by = '00000000-0000-4000-a000-000000000002';

-- ---------------------------------------------------------------------------
-- Properties
-- ---------------------------------------------------------------------------
insert into public.properties (
  id, organisation_id, nickname, address_line1, town, postcode, property_type, letting_mode, property_use,
  heating_fuel, has_gas_supply, oil_tank_location, oil_tank_bunded, oil_tank_last_serviced_on,
  stopcock_location, fuse_board_location, out_of_hours_contact_name, out_of_hours_contact_phone,
  pets_allowed, pets_conditions, latitude, longitude
)
select v.id, o.id, v.nickname, v.addr, 'Belfast', v.postcode, v.ptype::public.property_type, v.mode::public.letting_mode,
       'residential', v.fuel::public.heating_fuel, v.gas, v.tank, v.bunded, v.serviced::date,
       v.stopcock, v.fuse, v.ooh_name, v.ooh_phone, v.pets, v.pet_rules, v.lat, v.lng
from (values
  ('10000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000001'::uuid,
   'Rooms on Demo Avenue', '14 Demo Avenue', 'BT7 1AB', 'house', 'by_room', 'oil', false,
   'Rear yard, left of back door', true, '2026-03-14', 'Under kitchen sink', 'Hall cupboard',
   'Aoife Kerr', '+44 7700 900001', false, null, 54.5841, -5.9230),
  ('10000000-0000-4000-a000-000000000002'::uuid, '00000000-0000-4000-a000-000000000001'::uuid,
   'Sample Street flat', 'Flat 3, 22 Sample Street', 'BT9 6AA', 'flat', 'whole_property', 'mains_gas', true,
   null, null, null, 'Bathroom, behind panel', 'Above front door', 'Aoife Kerr', '+44 7700 900001',
   true, 'One cat or small dog. No pets left alone overnight.', 54.5760, -5.9400),
  ('10000000-0000-4000-a000-000000000003'::uuid, '00000000-0000-4000-a000-000000000002'::uuid,
   null, '7 Placeholder Road', 'BT4 1QQ', 'house', 'whole_property', 'oil', false,
   'Side passage', false, '2025-11-02', 'Utility room', 'Under stairs', 'Ciaran Boyd', '+44 7700 900002',
   false, null, 54.5990, -5.8800),
  ('10000000-0000-4000-a000-000000000004'::uuid, '00000000-0000-4000-a000-000000000010'::uuid,
   'Home', '3 Fictional Gardens', 'BT6 8ZZ', 'bungalow', 'whole_property', 'mains_gas', true,
   null, null, null, 'Garage', 'Garage', null, null, true, null, 54.5800, -5.9000)
) as v(id, owner_id, nickname, addr, postcode, ptype, mode, fuel, gas, tank, bunded, serviced,
       stopcock, fuse, ooh_name, ooh_phone, pets, pet_rules, lat, lng)
join public.organisations o on o.created_by = v.owner_id;

insert into public.property_access_notes (property_id, notes) values
  ('10000000-0000-4000-a000-000000000001', 'Key safe by front door, code given per job. Parking on street only.'),
  ('10000000-0000-4000-a000-000000000002', 'Buzz flat 3. Concierge holds a spare key 8am-6pm.');

-- Rooms (Demo Avenue is let room by room)
insert into public.rooms (id, property_id, name, floor_label, size_sqm, is_ensuite) values
  ('20000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', 'Room 1', 'Ground', 11.5, false),
  ('20000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', 'Room 2', 'First',  12.0, true),
  ('20000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', 'Room 3', 'First',   9.8, false),
  ('20000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001', 'Room 4', 'Second', 10.2, false);

-- Alarms: smoke and heat interlinked; CO near the boiler.
insert into public.property_alarms (property_id, room_id, kind, location_label, power, interlinked, installed_on, expires_on, last_tested_on) values
  ('10000000-0000-4000-a000-000000000001', null, 'smoke', 'Ground floor hall', 'mains_with_backup', true, '2024-10-01', '2034-10-01', '2026-11-01'),
  ('10000000-0000-4000-a000-000000000001', null, 'smoke', 'First floor landing', 'mains_with_backup', true, '2024-10-01', '2034-10-01', '2026-11-01'),
  ('10000000-0000-4000-a000-000000000001', null, 'heat', 'Kitchen', 'mains_with_backup', true, '2024-10-01', '2034-10-01', '2026-11-01'),
  ('10000000-0000-4000-a000-000000000001', null, 'carbon_monoxide', 'Boiler cupboard', 'sealed_battery', false, '2024-10-01', '2031-10-01', '2026-11-01'),
  ('10000000-0000-4000-a000-000000000002', null, 'smoke', 'Hall', 'mains_with_backup', true, '2023-05-10', '2033-05-10', '2026-09-15'),
  ('10000000-0000-4000-a000-000000000002', null, 'heat', 'Kitchen', 'mains_with_backup', true, '2023-05-10', '2033-05-10', '2026-09-15'),
  ('10000000-0000-4000-a000-000000000002', null, 'carbon_monoxide', 'Kitchen, near boiler', 'sealed_battery', false, '2023-05-10', '2026-12-20', '2026-09-15');

insert into public.property_fire_systems (property_id, grade, category, certificate_expires_on, notes) values
  ('10000000-0000-4000-a000-000000000001', 'D', 'LD2', null, 'Grade D interlinked system.');

-- Certificates (one EICR due soon, to show the amber "attention" state)
insert into public.certificates (organisation_id, property_id, kind, reference, issued_on, expires_on, issued_by_name)
select o.id, v.property_id, v.kind::public.certificate_kind, v.ref, v.issued::date, v.expires::date, v.issuer
from (values
  ('00000000-0000-4000-a000-000000000001'::uuid, null::uuid, 'landlord_registration', 'LRS-DEMO-0001', '2025-02-01', '2028-02-01', 'Landlord Registration Scheme'),
  ('00000000-0000-4000-a000-000000000001'::uuid, '10000000-0000-4000-a000-000000000001'::uuid, 'eicr', 'EICR-DEMO-114', '2021-12-15', '2026-12-15', 'Demo Electrical Services'),
  ('00000000-0000-4000-a000-000000000001'::uuid, '10000000-0000-4000-a000-000000000002'::uuid, 'gas_safety_record', 'GSR-DEMO-2207', '2026-09-20', '2027-09-20', 'Demo Gas Services'),
  ('00000000-0000-4000-a000-000000000001'::uuid, '10000000-0000-4000-a000-000000000002'::uuid, 'eicr', 'EICR-DEMO-220', '2025-04-02', '2030-04-02', 'Demo Electrical Services'),
  ('00000000-0000-4000-a000-000000000002'::uuid, null::uuid, 'landlord_registration', 'LRS-DEMO-0002', '2024-01-10', '2027-01-10', 'Landlord Registration Scheme')
) as v(owner_id, property_id, kind, ref, issued, expires, issuer)
join public.organisations o on o.created_by = v.owner_id;

-- ---------------------------------------------------------------------------
-- Tenancies: three separate households at Demo Avenue (triggers the HMO check)
-- ---------------------------------------------------------------------------
insert into public.tenancies (id, property_id, room_id, tenant_profile_id, household_label, occupants, start_date, status, created_by) values
  ('30000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001',
   '00000000-0000-4000-a000-000000000004', 'Doherty', 1, '2026-09-01', 'active', '00000000-0000-4000-a000-000000000001'),
  ('30000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000005', 'Walsh', 1, '2026-09-01', 'active', '00000000-0000-4000-a000-000000000001'),
  ('30000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000006', 'Kowalski', 1, '2026-10-01', 'active', '00000000-0000-4000-a000-000000000001'),
  -- Waiting for a tenant: use this one to demo the invite code
  ('30000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000002', null,
   null, 'Flat 3 household', 2, '2026-12-01', 'awaiting_tenant', '00000000-0000-4000-a000-000000000001');

insert into public.tenancy_safe_access_notes (tenancy_id, notes) values
  ('30000000-0000-4000-a000-000000000001', 'Tenant works nights; avoid visits before 1pm. Knock twice, ground floor door sticks.');

insert into public.tenant_preferences (tenancy_id, best_visit_times, has_pets, consent_contact, privacy_notice_version, consented_at) values
  ('30000000-0000-4000-a000-000000000001', 'Weekdays after 1pm', false, true, 'draft-0.1', now());

-- ---------------------------------------------------------------------------
-- Manager Niamh works for both landlords, one property each
-- ---------------------------------------------------------------------------
insert into public.manager_links (id, organisation_id, manager_profile_id, invited_email, initiated_by, status, created_by, decided_at)
select v.id, o.id, '00000000-0000-4000-a000-000000000003', 'niamh.manager@example.com', v.init::public.link_initiator, 'active', v.owner_id, now()
from (values
  ('40000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-a000-000000000001'::uuid, 'landlord'),
  ('40000000-0000-4000-a000-000000000002'::uuid, '00000000-0000-4000-a000-000000000002'::uuid, 'manager')
) as v(id, owner_id, init)
join public.organisations o on o.created_by = v.owner_id;

insert into public.manager_property_assignments (manager_link_id, property_id, created_by) values
  ('40000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('40000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000002');

-- ---------------------------------------------------------------------------
-- Tradespeople, a worker and verification records
-- ---------------------------------------------------------------------------
insert into public.trade_businesses (id, owner_profile_id, business_type, trading_name, companies_house_number, vat_number, verification_status) values
  ('50000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000007', 'sole_trader', 'Moore Plumbing & Heating', null, null, 'verified'),
  ('50000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000008', 'limited_company', 'Lagan Demo Electrical Ltd', 'NI000001', null, 'verified');

update public.account_verifications set status = 'verified', reviewed_at = now()
where profile_id in ('00000000-0000-4000-a000-000000000007', '00000000-0000-4000-a000-000000000008');

insert into public.worker_links (business_id, worker_profile_id, invited_email, added_via, status, created_by, decided_at) values
  ('50000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000009', 'ruairi.worker@example.com',
   'company_upload', 'active', '00000000-0000-4000-a000-000000000008', now());
-- Ruairi stays "pending": he cannot attend jobs until verified (enforced in Part 0.2).

insert into public.right_to_work_checks (subject_profile_id, method, checked_on, result, follow_up_on, check_reference, checked_by_name) values
  ('00000000-0000-4000-a000-000000000007', 'home_office_online_check', '2026-11-01', 'pass', null, 'DEMO-RTW-0007', 'Beyond DIY admin'),
  ('00000000-0000-4000-a000-000000000008', 'home_office_online_check', '2026-11-03', 'pass', '2027-11-03', 'DEMO-RTW-0008', 'Beyond DIY admin');

-- ---------------------------------------------------------------------------
-- Plans (bands and longer billing periods are decided in Part 11)
-- ---------------------------------------------------------------------------
insert into public.plans (code, name, audience, commission_bps, is_bespoke, sort_order) values
  ('starter',      'Starter',      'landlord',  800, false, 1),
  ('starter_plus', 'Starter Plus', 'landlord',  700, false, 2),
  ('growth',       'Growth',       'landlord',  600, false, 3),
  ('hmo_pro',      'HMO Pro',      'landlord',  500, false, 4),
  ('enterprise',   'Enterprise',   'landlord',  500, true,  5),
  ('homeowner',    'Homeowner',    'homeowner', null, false, 10);   -- price and commission: admin adds later

insert into public.plan_prices (plan_id, billing_period, price_pence)
select p.id, 'monthly', v.pence
from (values ('starter', 900), ('starter_plus', 1900), ('growth', 4500), ('hmo_pro', 7900),
             ('enterprise', 29900), ('homeowner', null)) as v(code, pence)
join public.plans p on p.code = v.code;

insert into public.subscriptions (organisation_id, plan_id, billing_period, status, commission_bps_snapshot, current_period_end)
select o.id, p.id, 'monthly', 'active', p.commission_bps, now() + interval '20 days'
from (values ('00000000-0000-4000-a000-000000000001'::uuid, 'starter_plus'),
             ('00000000-0000-4000-a000-000000000002'::uuid, 'starter')) as v(owner_id, plan_code)
join public.organisations o on o.created_by = v.owner_id
join public.plans p on p.code = v.plan_code;

commit;

-- Quick check: should list 12 demo profiles.
select account_type, full_name, email from public.profiles order by email;
