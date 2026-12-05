-- =============================================================================
-- Beyond DIY - TESTS for Part 11 (plans, Agency plan, super admin)
-- Run after schema-part-11.sql. All changes are undone. Every row should say PASS.
-- =============================================================================

create or replace function pg_temp.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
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

create or replace function pg_temp.new_user(p_id uuid, p_email text, p_name text, p_type text) returns void language plpgsql as $$
begin
  perform pg_temp.admin();
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email, 'x', now(), '{}',
          jsonb_build_object('full_name', p_name, 'account_type', p_type, 'confirmed_adult', 'true',
                             'privacy_notice_version', 'test', 'terms_version', 'test'), now(), now(), '', '', '', '');
end $$;

do $tests$
declare
  aoife  constant uuid := '00000000-0000-4000-a000-000000000001';
  ciaran constant uuid := '00000000-0000-4000-a000-000000000002';
  niamh  constant uuid := '00000000-0000-4000-a000-000000000003';
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  boss   constant uuid := 'e0000000-0000-4000-a000-000000000001';   -- Beyond DIY super admin
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  niamh_ciaran constant uuid := '40000000-0000-4000-a000-000000000002';
  res text[] := '{}';
  n int; t text; b boolean; v_org_c uuid; r record; v_offer uuid;
begin
  begin
  perform pg_temp.new_user(boss, 'admin@beyond-diy.example', 'Beyond Admin', 'owner');
  perform pg_temp.admin();
  update public.profiles set account_type = 'admin' where id = boss;   -- only possible in the SQL editor
  -- Part 12: staff also need a staff role (does nothing before Part 12).
  if to_regclass('public.staff_members') is not null then
    execute format('insert into public.staff_members (profile_id, role) values (%L, %L) on conflict (profile_id) do nothing', boss, 'super_admin');
  end if;
  select id into v_org_c from public.organisations where created_by = ciaran;

  -- P. Who can see and change plans
  perform pg_temp.login_anon();
  select count(*), min(monthly_pence) filter (where code = 'starter') into n, t from public.plan_catalogue();
  res := res || pg_temp.r('P1 Anyone can see the plans; Starter is free', n = 7 and t = '0', n || ' plans, starter ' || coalesce(t, '?'));
  begin
    perform * from public.admin_plans();
    res := res || pg_temp.r('P2 Someone not signed in can''t open the admin area', false, 'opened');
  exception when others then res := res || pg_temp.r('P2 Someone not signed in can''t open the admin area', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.admin_save_plan('growth', 'Growth', null, null, '{}', 1, 5, null, 1, null, null, null, true, 2);
    res := res || pg_temp.r('P3 A landlord can''t change prices', false, 'changed');
  exception when others then res := res || pg_temp.r('P3 A landlord can''t change prices', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  begin
    select count(*) into n from public.promotions;
    res := res || pg_temp.r('P4 App users can''t read offer codes', n = 0, n || ' rows');
  exception when others then res := res || pg_temp.r('P4 App users can''t read offer codes', true, 'blocked: ' || sqlerrm);
  end;

  -- L. Limits and choosing a plan (Ciaran is on Starter: 2 properties, 1 manager)
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select * into r from public.my_plan();
  res := res || pg_temp.r('L1 Ciaran sees Starter, 1 of 2 properties, 1 of 1 managers',
    r.plan_code = 'starter' and r.properties_used = 1 and r.property_max = 2 and r.managers_used = 1 and r.manager_limit = 1,
    r.plan_code || ' ' || r.properties_used || '/' || r.property_max || ', ' || r.managers_used || '/' || r.manager_limit);
  insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel)
  values (v_org_c, '2 Plan Street', 'BT1 1AA', 'house', 'oil');
  begin
    insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel)
    values (v_org_c, '3 Plan Street', 'BT1 1AA', 'house', 'oil');
    res := res || pg_temp.r('L2 Starter stops a 3rd property', false, 'added');
  exception when others then res := res || pg_temp.r('L2 Starter stops a 3rd property', sqlerrm like 'You''ve reached your plan''s limit of 2 properties%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.invite_manager_with_properties(v_org_c, 'second.manager@example.com', '{}');
    res := res || pg_temp.r('L3 Starter stops a 2nd manager', false, 'invited');
  exception when others then res := res || pg_temp.r('L3 Starter stops a 2nd manager', sqlerrm like 'You''ve reached your plan''s limit of 1 manager%', 'blocked: ' || sqlerrm);
  end;

  perform public.choose_plan('growth', 'annual');
  select * into r from public.my_plan();
  res := res || pg_temp.r('L4 Growth paid yearly: £9.99 x 12 less 20% = £95.90',
    r.plan_code = 'growth' and r.months = 12 and r.discount_bps = 2000 and r.period_total_pence = 9590, r.plan_code || ' ' || r.period_total_pence);
  insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel)
  values (v_org_c, '3 Plan Street', 'BT1 1AA', 'house', 'oil');
  select properties_used into n from public.my_plan();
  res := res || pg_temp.r('L5 On Growth, the 3rd property can be added', n = 3, n || ' properties');
  begin
    perform public.choose_plan('starter', 'monthly');
    res := res || pg_temp.r('L6 Can''t move down to a plan that''s too small', false, 'moved');
  exception when others then res := res || pg_temp.r('L6 Can''t move down to a plan that''s too small', sqlerrm like 'Too many properties for this plan: you have 3%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.choose_plan('enterprise', 'monthly');
    res := res || pg_temp.r('L7 The Custom plan can''t be picked in the app', false, 'picked');
  exception when others then res := res || pg_temp.r('L7 The Custom plan can''t be picked in the app', sqlerrm like 'That plan isn''t available%', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.choose_plan('growth', 'monthly');
    res := res || pg_temp.r('L8 A tenant can''t change a plan', false, 'changed');
  exception when others then res := res || pg_temp.r('L8 A tenant can''t change a plan', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select count(*) into n from public.subscriptions;
  res := res || pg_temp.r('L9 A manager can''t see the landlord''s billing', n = 0, n || ' rows');

  -- O. Launch offer BELFAST100 (Growth free for 6 months)
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.choose_plan('portfolio', 'monthly', 'BELFAST100');
    res := res || pg_temp.r('O1 An offer only works on its own plan', false, 'used');
  exception when others then res := res || pg_temp.r('O1 An offer only works on its own plan', sqlerrm like 'That offer code isn''t valid%', 'blocked: ' || sqlerrm);
  end;
  perform public.choose_plan('growth', 'monthly', ' belfast100 ');
  select * into r from public.my_plan();
  res := res || pg_temp.r('O2 Offer applied: on Growth, nothing to pay for now', r.plan_code = 'growth' and r.on_offer and r.period_total_pence = 0 and r.status = 'trialing', r.status || ' ' || r.period_total_pence);
  begin
    perform public.choose_plan('growth', 'monthly', 'BELFAST100');
    res := res || pg_temp.r('O3 The same landlord can''t use an offer twice', false, 'used');
  exception when others then res := res || pg_temp.r('O3 The same landlord can''t use an offer twice', sqlerrm like 'You have already used this offer%', 'blocked: ' || sqlerrm);
  end;

  -- A. Super admin
  perform pg_temp.admin(); perform pg_temp.login(boss);
  perform public.admin_save_plan('growth', 'Growth', null, 'For small portfolios.', array['Everything in Starter'], 1299, 5, null, 1, null, null, null, true, 2);
  select monthly_pence into n from public.plan_catalogue() where code = 'growth';
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select monthly_pence into t from public.my_plan();
  res := res || pg_temp.r('A1 New price shows for new sign-ups; Ciaran keeps the price he signed up at', n = 1299 and t = '999', 'catalogue ' || n || ', Ciaran ' || t);
  perform pg_temp.admin(); perform pg_temp.login(boss);
  select count(*) into n from public.admin_change_log(20) l where l.what = 'plan_prices' and l.changed_by = 'Beyond Admin' and 'price_pence' = any (l.fields);
  res := res || pg_temp.r('A2 The change is logged with who made it', n >= 1, n || ' entries');
  perform public.admin_set_discount('annual', 2500);
  select discount_bps into n from public.billing_discounts where billing_period = 'annual';
  res := res || pg_temp.r('A3 Admin changes the yearly discount to 25%', n = 2500, n::text);
  begin
    perform public.admin_set_discount('six_months', 6000);
    res := res || pg_temp.r('A4 A discount above 50% is refused', false, 'saved');
  exception when others then res := res || pg_temp.r('A4 A discount above 50% is refused', sqlerrm like 'Discount: 0%%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.admin_save_plan('starter', 'Starter', null, null, '{}', 0, 2, null, 1, null, null, null, false, 1);
    res := res || pg_temp.r('A5 The free Starter plan can''t be switched off', false, 'switched off');
  exception when others then res := res || pg_temp.r('A5 The free Starter plan can''t be switched off', sqlerrm like 'Starter and Homeowner%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.admin_save_plan('growth', 'Growth', null, null, '{}', 999, 5, null, 1, 2500, null, null, true, 2);
    res := res || pg_temp.r('A6 Commission above 20% is refused', false, 'saved');
  exception when others then res := res || pg_temp.r('A6 Commission above 20% is refused', sqlerrm like 'Commission:%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.admin_set_setting('plan_limits_enforced', 2);
    res := res || pg_temp.r('A7 On/off settings only take 0 or 1', false, 'saved');
  exception when others then res := res || pg_temp.r('A7 On/off settings only take 0 or 1', sqlerrm like 'Use 1 for on%', 'blocked: ' || sqlerrm);
  end;
  v_offer := public.admin_save_promotion(null, 'spring25', 'Spring offer', 'portfolio', 2, 50, null, true);
  begin
    perform public.admin_save_promotion(null, 'SPRING25', 'Copy', 'portfolio', 2, 50, null, true);
    res := res || pg_temp.r('A8 Offer codes must be unique', false, 'saved');
  exception when others then res := res || pg_temp.r('A8 Offer codes must be unique', sqlerrm like 'That offer code is already used%', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin();
  update public.promotions set places = 1 where id = v_offer;
  perform pg_temp.login(ciaran);
  perform public.choose_plan('portfolio', 'monthly', 'SPRING25');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.choose_plan('portfolio', 'monthly', 'SPRING25');
    res := res || pg_temp.r('A9 An offer stops when its places are used', false, 'used');
  exception when others then res := res || pg_temp.r('A9 An offer stops when its places are used', sqlerrm like 'Sorry, that offer is fully taken%', 'blocked: ' || sqlerrm);
  end;

  -- G. Agency plan (Niamh manages p1 for Aoife and p3 for Ciaran)
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select * into r from public.my_agency();
  res := res || pg_temp.r('G1 Before starting: 2 properties would cost the £29 minimum', r.status = 'none' and r.properties_covered = 2 and r.monthly_pence = 2900,
    r.status || ' ' || r.properties_covered || ' ' || r.monthly_pence);
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.choose_agency_plan('monthly');
    res := res || pg_temp.r('G2 A landlord can''t take the Agency plan', false, 'taken');
  exception when others then res := res || pg_temp.r('G2 A landlord can''t take the Agency plan', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  begin
    perform public.set_link_agency_pays(niamh_ciaran, true);
    res := res || pg_temp.r('G3 The agency must have a plan before it pays for a landlord', false, 'set');
  exception when others then res := res || pg_temp.r('G3 The agency must have a plan before it pays for a landlord', sqlerrm like 'Start the Agency plan first%', 'blocked: ' || sqlerrm);
  end;
  perform public.choose_agency_plan('monthly');
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select * into r from public.my_plan();
  res := res || pg_temp.r('G4 Once the agency pays, Ciaran''s plan stops counting that property', r.agency_paid_properties = 1 and r.properties_used = 2,
    r.properties_used || ' counted, ' || r.agency_paid_properties || ' paid by agency');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.set_link_agency_pays(niamh_ciaran, false);
    res := res || pg_temp.r('G5 Only the manager can change who pays', false, 'changed');
  exception when others then res := res || pg_temp.r('G5 Only the manager can change who pays', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  perform public.cancel_agency_plan();
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select agency_paid_properties into n from public.my_plan();
  res := res || pg_temp.r('G6 When the Agency plan ends, the landlord''s plan counts the property again', n = 0, n || ' paid by agency');

  -- X. Not signed in
  perform pg_temp.admin(); perform pg_temp.login_anon();
  begin
    perform * from public.my_plan();
    res := res || pg_temp.r('X1 Someone not signed in can''t read any plan details', false, 'read');
  exception when others then res := res || pg_temp.r('X1 Someone not signed in can''t read any plan details', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  raise exception using errcode = 'P0001', message = '__undo_test_changes__';
  exception when sqlstate 'P0001' then
    if sqlerrm <> '__undo_test_changes__' then raise; end if;
  end;

  insert into test_results (result, test, detail)
  select split_part(u, '|', 1), split_part(u, '|', 2), split_part(u, '|', 3) from unnest(res) as u;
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
