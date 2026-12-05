-- =============================================================================
-- Beyond DIY - SECURITY AND RULE TESTS, Part 0.1
-- Run after schema.sql and seed.sql. Every change these tests make is undone
-- at the end, so the demo data stays as it was.
--
-- Result: a table of PASS / FAIL rows. The first row is the summary.
-- Every row should say PASS.
-- =============================================================================

-- Helpers: pretend to be a signed-in user, or go back to admin.
create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function pg_temp.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

create or replace function pg_temp.admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.r(name text, ok boolean, detail text default '') returns text
language sql as $$ select case when coalesce(ok, false) then 'PASS' else 'FAIL' end || '|' || name || '|' || coalesce(detail, '') $$;

drop table if exists pg_temp.test_results;
create temp table test_results (n serial, result text, test text, detail text);

do $tests$
declare
  -- demo people (see seed.sql)
  aoife   constant uuid := '00000000-0000-4000-a000-000000000001';
  ciaran  constant uuid := '00000000-0000-4000-a000-000000000002';
  niamh   constant uuid := '00000000-0000-4000-a000-000000000003';
  sean    constant uuid := '00000000-0000-4000-a000-000000000004';
  erin    constant uuid := '00000000-0000-4000-a000-000000000005';
  tomas   constant uuid := '00000000-0000-4000-a000-000000000006';
  declan  constant uuid := '00000000-0000-4000-a000-000000000007';
  orla    constant uuid := '00000000-0000-4000-a000-000000000008';
  ruairi  constant uuid := '00000000-0000-4000-a000-000000000009';
  grainne constant uuid := '00000000-0000-4000-a000-000000000010';
  beth    constant uuid := '00000000-0000-4000-a000-000000000011';
  mairead constant uuid := '00000000-0000-4000-a000-000000000012';
  -- demo properties and tenancies
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';   -- Aoife, let by room
  p2 constant uuid := '10000000-0000-4000-a000-000000000002';   -- Aoife, flat
  p3 constant uuid := '10000000-0000-4000-a000-000000000003';   -- Ciaran
  p4 constant uuid := '10000000-0000-4000-a000-000000000004';   -- Grainne (homeowner)
  t1 constant uuid := '30000000-0000-4000-a000-000000000001';   -- Sean, room 1
  t4 constant uuid := '30000000-0000-4000-a000-000000000004';   -- awaiting tenant
  room4 constant uuid := '20000000-0000-4000-a000-000000000004';
  niamh_aoife_link constant uuid := '40000000-0000-4000-a000-000000000001';
  lagan constant uuid := '50000000-0000-4000-a000-000000000002';
  moore constant uuid := '50000000-0000-4000-a000-000000000001';

  res text[] := '{}';
  n int;
  b boolean;
  v_code text;
  v_text text;
  v_uuid uuid;
  i int;
begin
  begin  -- everything inside this block is rolled back at the end

  ---------------------------------------------------------------- A. Not signed in
  perform pg_temp.admin();
  begin
    perform pg_temp.login_anon();
    select count(*) into n from public.profiles;
    res := res || pg_temp.r('A1 Visitor cannot read profiles', n = 0, n || ' rows');
  exception when others then res := res || pg_temp.r('A1 Visitor cannot read profiles', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login_anon();
    select count(*) into n from public.properties;
    res := res || pg_temp.r('A2 Visitor cannot read properties', n = 0, n || ' rows');
  exception when others then res := res || pg_temp.r('A2 Visitor cannot read properties', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  perform pg_temp.login_anon();
  select count(*) into n from public.plans;
  -- Part 11: 7 active plans (Starter, Growth, Portfolio, HMO Pro, Custom, Homeowner, Agency); 6 before Part 11.
  res := res || pg_temp.r('A3 Visitor can read the active plans (pricing page)', n in (6, 7), n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login_anon();
    perform public.redeem_tenant_invite('ABCDEFGH');
    res := res || pg_temp.r('A4 Visitor cannot call app functions', false, 'function ran');
  exception when others then res := res || pg_temp.r('A4 Visitor cannot call app functions', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- B. Tenant isolation
  perform pg_temp.admin();
  perform pg_temp.login(sean);
  select count(*) into n from public.properties;
  res := res || pg_temp.r('B1 Tenant sees exactly 1 property (their home)', n = 1, n || ' rows');

  select count(*) into n from public.properties where id in (p2, p3, p4);
  res := res || pg_temp.r('B2 Tenant cannot see other properties', n = 0, n || ' rows');

  select count(*) into n from public.tenancies;
  res := res || pg_temp.r('B3 Tenant sees only their own tenancy, not housemates''', n = 1, n || ' rows');

  select count(*) into n from public.tenancy_safe_access_notes;
  res := res || pg_temp.r('B4 Tenant cannot read safe-access notes (even about them)', n = 0, n || ' rows');

  select count(*) into n from public.property_access_notes;
  res := res || pg_temp.r('B5 Tenant cannot read property access notes', n = 0, n || ' rows');

  select count(*) into n from public.rooms;
  res := res || pg_temp.r('B6 Tenant sees only their own room', n = 1, n || ' rows');

  select count(*) into n from public.profiles where id = aoife;
  res := res || pg_temp.r('B7 Tenant can see their landlord''s name', n = 1, n || ' rows');

  select count(*) into n from public.profiles where id in (ciaran, erin, declan);
  res := res || pg_temp.r('B8 Tenant cannot see unconnected people or housemates', n = 0, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    update public.tenancies set occupants = 5 where id = t1;
    get diagnostics n = row_count;
    res := res || pg_temp.r('B9 Tenant cannot edit their tenancy', n = 0, n || ' rows changed');
  exception when others then res := res || pg_temp.r('B9 Tenant cannot edit their tenancy', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    update public.profiles set account_type = 'admin' where id = sean;
    get diagnostics n = row_count;
    res := res || pg_temp.r('B10 Tenant cannot make themselves admin', n = 0, n || ' rows changed');
  exception when others then res := res || pg_temp.r('B10 Tenant cannot make themselves admin', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel)
    values (private.property_org(p1), '1 Attack Lane', 'BT1 1AA', 'house', 'oil');
    res := res || pg_temp.r('B11 Tenant cannot add a property to the landlord''s account', false, 'insert succeeded');
  exception when others then res := res || pg_temp.r('B11 Tenant cannot add a property to the landlord''s account', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  perform pg_temp.login(sean);
  update public.tenant_preferences set best_visit_times = 'Weekends only' where tenancy_id = t1;
  get diagnostics n = row_count;
  res := res || pg_temp.r('B12 Tenant CAN update their own visit times', n = 1, n || ' rows changed');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    update public.tenant_preferences set has_pets = true, pet_details = 'Dog' where tenancy_id = t1;
    res := res || pg_temp.r('B13 Tenant cannot add pets where pets are not allowed', false, 'update succeeded');
  exception when others then res := res || pg_temp.r('B13 Tenant cannot add pets where pets are not allowed', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(erin);
    update public.tenant_preferences set best_visit_times = 'hacked' where tenancy_id = t1;
    get diagnostics n = row_count;
    res := res || pg_temp.r('B14 Tenant cannot edit a housemate''s preferences', n = 0, n || ' rows changed');
  exception when others then res := res || pg_temp.r('B14 Tenant cannot edit a housemate''s preferences', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- C. Manager across two landlords
  perform pg_temp.admin();
  perform pg_temp.login(niamh);
  select count(*) into n from public.properties;
  select count(*) into i from public.properties where id in (p1, p3);
  res := res || pg_temp.r('C1 Manager sees only assigned properties (1 per landlord)', n = 2 and i = 2, n || ' rows');

  select count(*) into n from public.tenancy_safe_access_notes where tenancy_id = t1;
  res := res || pg_temp.r('C2 Assigned manager can read safe-access notes', n = 1, n || ' rows');

  select count(*) into n from public.subscriptions;
  res := res || pg_temp.r('C3 Manager cannot see billing', n = 0, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(niamh);
    insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel)
    values (private.property_org(p1), '2 Attack Lane', 'BT1 1AA', 'house', 'oil');
    res := res || pg_temp.r('C4 Manager cannot add properties', false, 'insert succeeded');
  exception when others then res := res || pg_temp.r('C4 Manager cannot add properties', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(niamh);
    insert into public.manager_property_assignments (manager_link_id, property_id) values (niamh_aoife_link, p2);
    res := res || pg_temp.r('C5 Manager cannot assign themselves more properties', false, 'insert succeeded');
  exception when others then res := res || pg_temp.r('C5 Manager cannot assign themselves more properties', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(niamh);
    perform public.invite_manager(private.property_org(p1), 'friend@example.com');
    res := res || pg_temp.r('C6 Manager cannot add other managers', false, 'invite created');
  exception when others then res := res || pg_temp.r('C6 Manager cannot add other managers', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  perform pg_temp.login(aoife);
  perform public.revoke_manager(niamh_aoife_link);
  perform pg_temp.admin();
  perform pg_temp.login(niamh);
  select count(*) into n from public.properties;
  res := res || pg_temp.r('C7 Revoked manager loses access straight away', n = 1, n || ' rows (only Ciaran''s left)');

  -- Happy path: manager asks to join, landlord approves.
  perform pg_temp.admin();
  perform pg_temp.login(niamh);
  perform public.request_manager_link('aoife.owner@example.com');
  perform pg_temp.admin();
  perform pg_temp.login(aoife);
  select l.id into v_uuid from public.manager_links l where l.status = 'requested' and l.manager_profile_id = niamh;
  perform public.decide_manager_request(v_uuid, true);
  select count(*) into n from public.manager_links where id = v_uuid and status = 'active';
  res := res || pg_temp.r('C8 Manager can ask to join and the landlord can approve', n = 1, n || ' active');

  -- Happy path: landlord invites by email, manager accepts.
  perform public.revoke_manager(v_uuid);
  v_uuid := public.invite_manager(private.property_org(p1), 'Niamh.Manager@example.com');
  perform pg_temp.admin();
  perform pg_temp.login(niamh);
  select count(*) into n from public.my_pending_invites() where link_id = v_uuid;
  perform public.respond_to_manager_invite(v_uuid, true);
  select count(*) into i from public.manager_links where id = v_uuid and status = 'active';
  res := res || pg_temp.r('C9 Landlord can invite a manager by email; manager sees and accepts it', n = 1 and i = 1, n || ' pending, ' || i || ' active');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    perform public.respond_to_manager_invite(v_uuid, true);
    res := res || pg_temp.r('C10 Someone else cannot accept a manager invite', false, 'accepted');
  exception when others then res := res || pg_temp.r('C10 Someone else cannot accept a manager invite', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- D. Landlords
  perform pg_temp.admin();
  perform pg_temp.login(aoife);
  select count(*) into n from public.properties;
  res := res || pg_temp.r('D1 Landlord sees only their own 2 properties', n = 2, n || ' rows');

  perform pg_temp.admin();
  perform pg_temp.login(ciaran);
  select count(*) into n from public.tenancies where property_id in (p1, p2);
  update public.properties set nickname = 'hacked' where id = p1;
  get diagnostics i = row_count;
  res := res || pg_temp.r('D2 Another landlord cannot read or edit Aoife''s data', n = 0 and i = 0, n || ' read, ' || i || ' changed');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    update public.properties set organisation_id = private.property_org(p3) where id = p1;
    res := res || pg_temp.r('D3 Landlord cannot move a property to another account', false, 'update succeeded');
  exception when others then res := res || pg_temp.r('D3 Landlord cannot move a property to another account', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    update public.properties set managed_by_beyond_diy = true where id = p1;
    res := res || pg_temp.r('D4 Landlord cannot switch on Beyond DIY management directly', false, 'update succeeded');
  exception when others then res := res || pg_temp.r('D4 Landlord cannot switch on Beyond DIY management directly', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  perform pg_temp.login(aoife);
  select may_need_hmo_licence into b from public.property_hmo_check(p1);
  res := res || pg_temp.r('D5 HMO check flags 3 people / 3 households', b, 'flag = ' || b);
  select may_need_hmo_licence into b from public.property_hmo_check(p2);
  res := res || pg_temp.r('D6 HMO check does not flag the single-household flat', not b, 'flag = ' || b);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(ciaran);
    perform public.property_hmo_check(p1);
    res := res || pg_temp.r('D7 Another landlord cannot run checks on Aoife''s property', false, 'function ran');
  exception when others then res := res || pg_temp.r('D7 Another landlord cannot run checks on Aoife''s property', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel)
    values (private.property_org(p1), '9 Bad Postcode', 'SW1A 1AA', 'house', 'oil');
    res := res || pg_temp.r('D8 Non-NI postcode is rejected', false, 'insert succeeded');
  exception when others then res := res || pg_temp.r('D8 Non-NI postcode is rejected', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- E. Tenant invite codes
  perform pg_temp.admin();
  perform pg_temp.login(aoife);
  select c.code into v_code from public.create_tenant_invite(t4) c;
  res := res || pg_temp.r('E1 Invite code is 8 characters from the safe alphabet',
                          v_code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$', 'code looks right');

  perform pg_temp.admin();
  select count(*) into n from public.tenant_invites
  where tenancy_id = t4 and used_at is null and revoked_at is null
    and length(code_hash) = 32 and position(convert_to(v_code, 'UTF8') in code_hash) = 0;
  res := res || pg_temp.r('E2 Only a hash of the code is stored, never the code', n = 1, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    select code_hash::text into v_text from public.tenant_invites limit 1;
    res := res || pg_temp.r('E3 App users cannot read the stored hash', false, 'hash readable');
  exception when others then res := res || pg_temp.r('E3 App users cannot read the stored hash', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.redeem_tenant_invite(v_code);
    res := res || pg_temp.r('E4 A landlord account cannot redeem a tenant code', false, 'redeemed');
  exception when others then res := res || pg_temp.r('E4 A landlord account cannot redeem a tenant code', true, 'blocked: ' || sqlerrm);
  end;

  -- Rate limit: 5 wrong guesses, then even the right code is refused for 15 minutes.
  perform pg_temp.admin();
  perform pg_temp.login(erin);
  for i in 1..5 loop
    select r.ok into b from public.redeem_tenant_invite('ZZZZZZZZ') r;
  end loop;
  select r.message into v_text from public.redeem_tenant_invite(v_code) r;
  res := res || pg_temp.r('E5 After 5 wrong guesses, the account is locked out for 15 minutes',
                          v_text like 'Too many attempts%', v_text);

  perform pg_temp.admin();
  perform pg_temp.login(mairead);
  select r.tenancy_id into v_uuid from public.redeem_tenant_invite(lower(v_code)) r;   -- lower case is accepted
  select count(*) into n from public.properties where id = p2;
  res := res || pg_temp.r('E6 New tenant redeems the code and can see their new home', v_uuid = t4 and n = 1, n || ' rows');

  perform pg_temp.admin();
  perform pg_temp.login(tomas);
  select r.ok, r.message into b, v_text from public.redeem_tenant_invite(v_code) r;
  res := res || pg_temp.r('E7 A used code cannot be used again', not b, v_text);

  -- Expired code
  perform pg_temp.admin();
  perform pg_temp.login(aoife);
  insert into public.tenancies (property_id, room_id, household_label, occupants, start_date)
  values (p1, room4, 'Room 4 household', 1, current_date + 7) returning id into v_uuid;
  select c.code into v_code from public.create_tenant_invite(v_uuid) c;
  perform pg_temp.admin();
  update public.tenant_invites set expires_at = now() - interval '1 minute' where tenancy_id = v_uuid;
  perform pg_temp.login(tomas);
  select r.ok, r.message into b, v_text from public.redeem_tenant_invite(v_code) r;
  res := res || pg_temp.r('E8 An expired code is refused', not b, v_text);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    insert into public.tenancies (property_id, room_id, household_label, start_date, status, tenant_profile_id)
    values (p1, room4, 'Sneaky', current_date, 'active', sean);
    res := res || pg_temp.r('E9 Landlord cannot attach a tenant without a code', false, 'insert succeeded');
  exception when others then res := res || pg_temp.r('E9 Landlord cannot attach a tenant without a code', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- F. Tradespeople and verification
  perform pg_temp.admin();
  begin
    perform pg_temp.login(ruairi);
    update public.account_verifications set status = 'verified' where profile_id = ruairi;
    get diagnostics n = row_count;
    res := res || pg_temp.r('F1 Worker cannot verify themselves', n = 0, n || ' rows changed');
  exception when others then res := res || pg_temp.r('F1 Worker cannot verify themselves', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    update public.trade_businesses set verification_status = 'verified' where id = moore;
    res := res || pg_temp.r('F2 Tradesperson cannot change their business verification', false, 'update succeeded');
  exception when others then res := res || pg_temp.r('F2 Tradesperson cannot change their business verification', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  perform pg_temp.login(ruairi);
  select count(*) into n from public.trade_businesses where id = lagan;
  select count(*) into i from public.trade_businesses where id = moore;
  res := res || pg_temp.r('F3 Worker sees their employer only', n = 1 and i = 0, n || '/' || i);

  perform pg_temp.admin();
  perform pg_temp.login(declan);
  select count(*) into n from public.right_to_work_checks;
  res := res || pg_temp.r('F4 People see only their own right-to-work record', n = 1, n || ' rows');

  perform pg_temp.admin();
  perform pg_temp.login(declan);
  v_uuid := public.invite_worker(moore, 'ruairi.worker@example.com', 'tradesperson_invite');
  perform pg_temp.admin();
  begin
    perform pg_temp.login(ruairi);
    perform public.respond_to_worker_invite(v_uuid, true);
    res := res || pg_temp.r('F5 Worker cannot have two active employers', false, 'accepted');
  exception when others then res := res || pg_temp.r('F5 Worker cannot have two active employers', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    insert into public.trade_businesses (owner_profile_id, business_type, trading_name) values (sean, 'sole_trader', 'Fake Trades');
    res := res || pg_temp.r('F6 Only tradesperson accounts can create a business', false, 'insert succeeded');
  exception when others then res := res || pg_temp.r('F6 Only tradesperson accounts can create a business', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- G. Homeowner and team member
  perform pg_temp.admin();
  perform pg_temp.login(grainne);
  select count(*) into n from public.properties;
  select count(*) into i from public.properties where id = p4;
  res := res || pg_temp.r('G1 Homeowner sees only their own home', n = 1 and i = 1, n || ' rows');

  perform pg_temp.admin();
  perform pg_temp.login(beth);
  select count(*) into n from public.properties;
  res := res || pg_temp.r('G2 Team member sees nothing while the feature is off', n = 0, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.enable_beyond_diy_management(p1, true, true);
    res := res || pg_temp.r('G3 "Beyond DIY manages this" is blocked while the flag is off', false, 'enabled');
  exception when others then res := res || pg_temp.r('G3 "Beyond DIY manages this" is blocked while the flag is off', true, 'blocked: ' || sqlerrm);
  end;

  -- With the flag ON: landlord opts in, admin assigns a team member.
  perform pg_temp.admin();
  update public.feature_flags set enabled = true where key = 'beyond_diy_managed';
  perform pg_temp.login(aoife);
  perform public.enable_beyond_diy_management(p2, true, false);
  perform pg_temp.admin();
  update public.beyond_diy_management set team_member_profile_id = beth where property_id = p2;
  perform pg_temp.login(beth);
  select count(*) into n from public.properties where id = p2;
  select count(*) into i from public.tenancy_safe_access_notes;
  res := res || pg_temp.r('G4 With the flag on, the assigned team member sees the property', n = 1, n || ' rows');
  res := res || pg_temp.r('G5 Team member still cannot read tenants'' safe-access notes', i = 0, i || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.enable_beyond_diy_management(p1, false, false);
    res := res || pg_temp.r('G6 Opting in requires accepting the conflict-of-interest notice', false, 'enabled');
  exception when others then res := res || pg_temp.r('G6 Opting in requires accepting the conflict-of-interest notice', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.archive_property(p1);
    res := res || pg_temp.r('G7 A property with active tenants cannot be archived', false, 'archived');
  exception when others then res := res || pg_temp.r('G7 A property with active tenants cannot be archived', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- H. Sign-up, audit and configuration
  perform pg_temp.admin();
  begin
    insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
            'attacker@example.com', '{"account_type":"admin","full_name":"Mallory"}', now(), now());
    res := res || pg_temp.r('H1 Nobody can sign up as admin or team member', false, 'sign-up accepted');
  exception when others then res := res || pg_temp.r('H1 Nobody can sign up as admin or team member', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  select count(*) into n from private.audit_log
  where table_name = 'manager_links' and action = 'UPDATE' and actor_id = aoife and new_data ->> 'status' = 'revoked';
  res := res || pg_temp.r('H2 Audit log recorded who revoked the manager', n >= 1, n || ' entries');

  perform pg_temp.admin();
  begin
    delete from private.audit_log;
    res := res || pg_temp.r('H3 Audit log cannot be deleted, even by admin', false, 'deleted');
  exception when others then res := res || pg_temp.r('H3 Audit log cannot be deleted, even by admin', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  select count(*) into n from pg_tables where schemaname = 'public' and not rowsecurity;
  res := res || pg_temp.r('H4 Every public table has Row Level Security on', n = 0, n || ' tables without RLS');

  select count(*) into n from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public' and table_name not in ('plans', 'plan_prices', 'billing_discounts');  -- Part 11: upfront discounts are public too
  res := res || pg_temp.r('H5 Visitors have no access to any table except plans', n = 0, n || ' grants');

  select count(*) into n from information_schema.role_table_grants
  where grantee in ('anon', 'authenticated') and table_schema = 'private';
  res := res || pg_temp.r('H6 App users have no access to private tables', n = 0, n || ' grants');

  select count(*) into n from storage.buckets
  where id in ('property-documents', 'avatars', 'verification-evidence') and public;
  res := res || pg_temp.r('H7 All storage buckets are private', n = 0, n || ' public buckets');

  select count(*) into n
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false);
  res := res || pg_temp.r('H8 Every privileged function has a locked search_path', n = 0, n || ' unsafe functions');

  -- Account erasure (UK GDPR): deleting a person must work and leave no dangling links.
  perform pg_temp.admin();
  begin
    delete from auth.users where id in (aoife, sean, niamh, declan);
    select count(*) into n from public.profiles where id in (aoife, sean, niamh, declan);
    res := res || pg_temp.r('H9 Accounts can be fully deleted on request (UK GDPR erasure)', n = 0, n || ' profiles left');
  exception when others then res := res || pg_temp.r('H9 Accounts can be fully deleted on request (UK GDPR erasure)', false, sqlerrm);
  end;

  -- Undo everything this test run changed.
  perform pg_temp.admin();
  raise exception using errcode = 'P0001', message = '__undo_test_changes__';
  exception when sqlstate 'P0001' then
    if sqlerrm <> '__undo_test_changes__' then raise; end if;
  end;

  select count(*) into n from public.manager_links where manager_profile_id = niamh and status = 'active';
  select count(*) into i from public.tenancies where id = t4 and status = 'awaiting_tenant';
  res := res || pg_temp.r('Z1 Demo data is back exactly as it was after the tests', n = 2 and i = 1,
                          n || ' manager links, ' || i || ' open tenancy');

  insert into test_results (result, test, detail)
  select split_part(x, '|', 1), split_part(x, '|', 2), split_part(x, '|', 3) from unnest(res) as x;
end $tests$;

select result, test, detail from (
  select 0 as n,
         case when count(*) filter (where result = 'FAIL') = 0 then 'PASS' else 'FAIL' end as result,
         'SUMMARY: ' || count(*) filter (where result = 'PASS') || ' of ' || count(*) || ' tests passed' as test,
         '' as detail
  from test_results
  union all
  select n, result, test, detail from test_results
) t
order by n;
