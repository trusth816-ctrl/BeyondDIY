-- =============================================================================
-- Beyond DIY - TESTS for Part 10 (managers and team)
-- Run after schema-part-10.sql. All changes are undone. Every row should say PASS.
-- =============================================================================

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
  nm     constant uuid := 'd0000000-0000-4000-a000-000000000001';   -- new manager
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  p2 constant uuid := '10000000-0000-4000-a000-000000000002';
  p3 constant uuid := '10000000-0000-4000-a000-000000000003';
  niamh_kerr constant uuid := '40000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; b boolean; ids uuid[]; v_org_a uuid; v_org_c uuid; v_link uuid; v_req uuid;
begin
  begin
  perform pg_temp.new_user(nm, 'new.manager@example.com', 'Sinead Hughes', 'manager');
  perform pg_temp.admin();
  -- Part 11: plan limits have their own tests; switch them off here (does nothing before Part 11).
  update public.app_settings set int_value = 0 where key = 'plan_limits_enforced';
  select id into v_org_a from public.organisations where created_by = aoife;
  select id into v_org_c from public.organisations where created_by = ciaran;

  -- A. Inviting a manager with properties
  perform pg_temp.login(ciaran);
  begin
    perform public.invite_manager_with_properties(v_org_a, 'new.manager@example.com', array[p1]);
    res := res || pg_temp.r('A1 Another landlord can''t add managers to Aoife''s account', false, 'invited');
  exception when others then res := res || pg_temp.r('A1 Another landlord can''t add managers to Aoife''s account', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.invite_manager_with_properties(v_org_a, 'new.manager@example.com', array[p3]);
    res := res || pg_temp.r('A2 Can''t give a manager someone else''s property', false, 'invited');
  exception when others then res := res || pg_temp.r('A2 Can''t give a manager someone else''s property', sqlerrm like 'Choose properties%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.invite_manager_with_properties(v_org_a, 'Aoife.Owner@example.com', '{}');
    res := res || pg_temp.r('A3 A landlord can''t add themselves as a manager', false, 'invited');
  exception when others then res := res || pg_temp.r('A3 A landlord can''t add themselves as a manager', sqlerrm like '%add yourself%', 'blocked: ' || sqlerrm);
  end;

  v_link := public.invite_manager_with_properties(v_org_a, ' New.Manager@example.com ', array[p2]);
  select property_ids, m.status::text into ids, t from public.org_managers() m where m.link_id = v_link;
  res := res || pg_temp.r('A4 Invite saved with the chosen property, shown in the team list', ids = array[p2] and t = 'invited', coalesce(t, 'missing'));

  begin
    perform public.invite_manager_with_properties(v_org_a, 'new.manager@example.com', array[p2]);
    res := res || pg_temp.r('A5 The same person can''t be invited twice', false, 'invited');
  exception when others then res := res || pg_temp.r('A5 The same person can''t be invited twice', sqlerrm like '%already invited%', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select count(*) into n from public.org_managers();
  res := res || pg_temp.r('A6 A manager can''t see the landlord''s team list', n = 0, n || ' rows');
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select count(*) into n from public.org_managers() m where m.organisation_id = v_org_a;
  res := res || pg_temp.r('A7 Another landlord can''t see Aoife''s team', n = 0, n || ' rows');

  -- B. Accepting
  perform pg_temp.admin(); perform pg_temp.login(nm);
  select count(*) into n from public.properties where id = p2;
  res := res || pg_temp.r('B1 Before accepting, the manager can''t see the property', n = 0, n || ' rows');

  perform pg_temp.admin(); perform pg_temp.login(niamh);
  begin
    perform public.respond_to_manager_invite(v_link, true);
    res := res || pg_temp.r('B2 A different manager can''t accept someone else''s invite', false, 'accepted');
  exception when others then res := res || pg_temp.r('B2 A different manager can''t accept someone else''s invite', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(nm);
  perform public.respond_to_manager_invite(v_link, true);
  select count(*) into n from public.properties where id = p2;
  res := res || pg_temp.r('B3 Accepting gives access to exactly the chosen property', n = 1, n || ' rows');
  select count(*) into n from public.properties where id = p1;
  res := res || pg_temp.r('B4 The manager can''t see properties they weren''t given', n = 0, n || ' rows');

  begin
    perform public.set_manager_properties(v_link, array[p1, p2]);
    res := res || pg_temp.r('B5 A manager can''t give themselves more properties', false, 'changed');
  exception when others then res := res || pg_temp.r('B5 A manager can''t give themselves more properties', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  begin
    insert into public.manager_property_assignments (manager_link_id, property_id) values (v_link, p1);
    res := res || pg_temp.r('B6 A manager can''t add a property directly in the table', false, 'inserted');
  exception when others then res := res || pg_temp.r('B6 A manager can''t add a property directly in the table', true, 'blocked: ' || sqlerrm);
  end;

  -- C. Changing properties
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.set_manager_properties(v_link, array[p1]);
  perform pg_temp.admin(); perform pg_temp.login(nm);
  select (select count(*) from public.properties where id = p1) = 1 and (select count(*) from public.properties where id = p2) = 0 into b;
  res := res || pg_temp.r('C1 Landlord switches the manager to another property: access follows', b, '');

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.set_manager_properties(v_link, array[p3]);
    res := res || pg_temp.r('C2 Can''t switch a manager to someone else''s property', false, 'changed');
  exception when others then res := res || pg_temp.r('C2 Can''t switch a manager to someone else''s property', sqlerrm like 'Choose properties%', 'blocked: ' || sqlerrm);
  end;
  select count(*) into n from public.property_managers(p1);
  res := res || pg_temp.r('C3 The property page lists both managers of p1', n = 2, n || ' managers');
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  begin
    perform * from public.property_managers(p1);
    res := res || pg_temp.r('C4 Another landlord can''t see who manages Aoife''s property', false, 'shown');
  exception when others then res := res || pg_temp.r('C4 Another landlord can''t see who manages Aoife''s property', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;

  -- D. Manager's landlords and leaving
  perform pg_temp.admin(); perform pg_temp.login(nm);
  select count(*) into n from public.manager_landlords() l where l.status = 'active' and l.properties = 1;
  res := res || pg_temp.r('D1 The manager sees Kerr Lettings, active, with 1 property', n = 1, n || ' rows');

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.leave_landlord(niamh_kerr);
    res := res || pg_temp.r('D2 A landlord can''t use "leave" on a manager''s behalf', false, 'ended');
  exception when others then res := res || pg_temp.r('D2 A landlord can''t use "leave" on a manager''s behalf', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(nm);
  perform public.leave_landlord(v_link);
  select count(*) into n from public.properties where id = p1;
  select count(*) + n into n from public.manager_landlords();
  res := res || pg_temp.r('D3 After leaving, the manager loses access and the landlord disappears from their list', n = 0, n || ' left');

  -- E. Manager asks; landlord approves with properties
  perform public.request_manager_link('ciaran.owner@example.com');
  select l.link_id into v_req from public.manager_landlords() l where l.status = 'requested';
  res := res || pg_temp.r('E1 Request shows as Pending for the manager', v_req is not null, '');

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.approve_manager_request(v_req, array[p1]);
    res := res || pg_temp.r('E2 Aoife can''t approve a request sent to Ciaran', false, 'approved');
  exception when others then res := res || pg_temp.r('E2 Aoife can''t approve a request sent to Ciaran', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  begin
    perform public.approve_manager_request(v_req, array[p1]);
    res := res || pg_temp.r('E3 Ciaran can''t approve with Aoife''s property', false, 'approved');
  exception when others then res := res || pg_temp.r('E3 Ciaran can''t approve with Aoife''s property', sqlerrm like 'Choose properties%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.approve_manager_request(v_req, array[p3, null]);
    res := res || pg_temp.r('E4 A list with a blank entry is refused', false, 'approved');
  exception when others then res := res || pg_temp.r('E4 A list with a blank entry is refused', sqlerrm like 'Choose properties%', 'blocked: ' || sqlerrm);
  end;
  perform public.approve_manager_request(v_req, array[p3]);
  perform pg_temp.admin(); perform pg_temp.login(nm);
  select count(*) into n from public.properties where id = p3;
  res := res || pg_temp.r('E5 Approved with p3: the manager can now see it', n = 1, n || ' rows');

  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  begin
    perform public.approve_manager_request(v_req, array[p3]);
    res := res || pg_temp.r('E6 An already-approved request can''t be approved again', false, 'approved');
  exception when others then res := res || pg_temp.r('E6 An already-approved request can''t be approved again', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform public.set_manager_properties(v_req, null);
  perform pg_temp.admin(); perform pg_temp.login(nm);
  select count(*) into n from public.properties where id = p3;
  select count(*) into b from public.manager_landlords() l where l.status = 'active';
  res := res || pg_temp.r('E7 Clearing all properties removes access but keeps the manager linked', n = 0 and b, n || ' rows');

  -- F. Not signed in
  perform pg_temp.admin();
  perform set_config('role', 'anon', true);
  begin
    perform * from public.org_managers();
    res := res || pg_temp.r('F1 Someone not signed in can''t read any team list', false, 'read');
  exception when others then res := res || pg_temp.r('F1 Someone not signed in can''t read any team list', sqlstate = '42501', 'blocked: ' || sqlerrm);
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
