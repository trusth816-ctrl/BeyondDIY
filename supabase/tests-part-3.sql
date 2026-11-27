-- =============================================================================
-- Beyond DIY - TESTS for Part 3 (add property, rooms, HMO details and documents)
-- Run after schema-part-3.sql. All changes are undone. Every row should say PASS.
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

do $tests$
declare
  aoife   constant uuid := '00000000-0000-4000-a000-000000000001';
  ciaran  constant uuid := '00000000-0000-4000-a000-000000000002';
  niamh   constant uuid := '00000000-0000-4000-a000-000000000003';
  sean    constant uuid := '00000000-0000-4000-a000-000000000004';
  grainne constant uuid := '00000000-0000-4000-a000-000000000010';
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  p2 constant uuid := '10000000-0000-4000-a000-000000000002';
  res text[] := '{}';
  n int; v_org uuid; v_prop uuid; v_room uuid; t text;
begin
  begin

  -- A. Creating a property the way the wizard does
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select m.organisation_id into v_org from public.organisation_members m where m.profile_id = aoife and m.is_lead;
  insert into public.properties (organisation_id, nickname, address_line1, town, postcode, property_type, letting_mode,
                                 property_use, heating_fuel, has_gas_supply, bedrooms, pets_allowed, declared_hmo)
  values (v_org, 'Wizard test', '5 Test Terrace', 'Belfast', 'BT9 5AB', 'house', 'by_room', 'residential', 'mains_gas',
          true, 4, false, true)
  returning id into v_prop;
  res := res || pg_temp.r('A1 A landlord can add a property with bedrooms (wizard step 1-2)', v_prop is not null, '');

  insert into public.rooms (property_id, name, floor_label, size_sqm) values
    (v_prop, 'Room 1', 'Ground', 10), (v_prop, 'Room 2', 'First', 11), (v_prop, 'Room 3', 'First', 9.5);
  select count(*) into n from public.rooms where property_id = v_prop;
  res := res || pg_temp.r('A2 Rooms are added to a room-by-room property', n = 3, n || ' rooms');

  begin
    insert into public.rooms (property_id, name) values (v_prop, 'Room 1');
    res := res || pg_temp.r('A3 Two rooms in one property cannot share a name', false, 'inserted');
  exception when others then res := res || pg_temp.r('A3 Two rooms in one property cannot share a name', true, 'blocked: ' || sqlerrm);
  end;

  insert into public.property_hmo_details (property_id, licence_number, licence_expires_on, licence_holders,
                                           managing_agent_name, max_occupants, shared_kitchens, shared_bathrooms,
                                           planning_reference, council_district)
  values (v_prop, 'HMO-DEMO-1', '2030-01-31', 'Aoife Kerr', 'Niamh Quinn', 5, 1, 2, 'LA04/2020/0001/F', 'Belfast');
  select council_district into t from public.property_hmo_details where property_id = v_prop;
  res := res || pg_temp.r('A4 HMO licence details save, including shared kitchens/bathrooms and council district', t = 'Belfast', t);

  -- B. Landlord registration: one per landlord; property certificates: one current per kind
  insert into public.certificates (organisation_id, property_id, kind, reference, expires_on)
  values (v_org, v_prop, 'gas_safety_record', 'GSR-1', current_date + 300);
  begin
    insert into public.certificates (organisation_id, property_id, kind, reference) values (v_org, v_prop, 'gas_safety_record', 'GSR-2');
    res := res || pg_temp.r('B1 Only one current certificate of each kind per property', false, 'inserted');
  exception when others then res := res || pg_temp.r('B1 Only one current certificate of each kind per property', true, 'blocked: ' || sqlerrm);
  end;
  begin
    insert into public.certificates (organisation_id, kind, reference) values (v_org, 'landlord_registration', 'LRS-DUPLICATE');
    res := res || pg_temp.r('B2 Only one landlord registration per landlord', false, 'inserted');
  exception when others then res := res || pg_temp.r('B2 Only one landlord registration per landlord', true, 'blocked: ' || sqlerrm);
  end;

  -- C. HMO documents
  insert into public.hmo_documents (property_id, kind, file_path, valid_until)
  values (v_prop, 'fire_risk_assessment', v_org || '/' || v_prop || '/hmo/fra.pdf', current_date + 365);
  insert into public.hmo_documents (property_id, kind, not_applicable) values (v_prop, 'emergency_lighting', true);
  select count(*) into n from public.hmo_documents where property_id = v_prop;
  res := res || pg_temp.r('C1 HMO documents can be uploaded or marked "not applicable"', n = 2, n || ' records');

  begin
    insert into public.hmo_documents (property_id, kind, file_path) values (v_prop, 'proof_of_ownership', 'someone-else/' || p2 || '/x.pdf');
    res := res || pg_temp.r('C2 A document cannot point at a file outside this property''s folder', false, 'inserted');
  exception when others then res := res || pg_temp.r('C2 A document cannot point at a file outside this property''s folder', true, 'blocked: ' || sqlerrm);
  end;

  begin
    insert into public.hmo_documents (property_id, kind, file_path) values (v_prop, 'proof_of_ownership', v_org || '/' || v_prop || '/../../x.pdf');
    res := res || pg_temp.r('C3 File paths with ".." are refused', false, 'inserted');
  exception when others then res := res || pg_temp.r('C3 File paths with ".." are refused', true, 'blocked: ' || sqlerrm);
  end;

  begin
    insert into public.hmo_documents (property_id, kind, not_applicable, file_path)
    values (v_prop, 'funding_letter', true, v_org || '/' || v_prop || '/hmo/f.pdf');
    res := res || pg_temp.r('C4 A document cannot be both uploaded and "not applicable"', false, 'inserted');
  exception when others then res := res || pg_temp.r('C4 A document cannot be both uploaded and "not applicable"', true, 'blocked: ' || sqlerrm);
  end;

  begin
    insert into public.certificates (organisation_id, property_id, kind, file_path)
    values (v_org, v_prop, 'eicr', private.property_org(p1) || '/' || p1 || '/eicr.pdf');
    res := res || pg_temp.r('C5 A certificate cannot point at another property''s file', false, 'inserted');
  exception when others then res := res || pg_temp.r('C5 A certificate cannot point at another property''s file', true, 'blocked: ' || sqlerrm);
  end;

  -- D. Who can see and change it
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select count(*) into n from public.hmo_documents where property_id = v_prop;
  select count(*) into n from public.properties where id = v_prop;
  res := res || pg_temp.r('D1 Another landlord cannot see the new property or its documents', n = 0, n || ' rows');
  begin
    insert into public.hmo_documents (property_id, kind, not_applicable) values (v_prop, 'evacuation_plan', true);
    res := res || pg_temp.r('D2 Another landlord cannot add documents to it', false, 'inserted');
  exception when others then res := res || pg_temp.r('D2 Another landlord cannot add documents to it', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.hmo_documents;
  res := res || pg_temp.r('D3 Tenants cannot see HMO documents', n = 0, n || ' rows');

  perform pg_temp.admin(); perform pg_temp.login(niamh);
  insert into public.hmo_documents (property_id, kind, not_applicable) values (p1, 'evacuation_plan', true);
  get diagnostics n = row_count;
  res := res || pg_temp.r('D4 An assigned manager can keep HMO documents up to date', n = 1, n || ' rows');
  begin
    insert into public.hmo_documents (property_id, kind, not_applicable) values (p2, 'evacuation_plan', true);
    res := res || pg_temp.r('D5 A manager cannot touch properties not assigned to them', false, 'inserted');
  exception when others then res := res || pg_temp.r('D5 A manager cannot touch properties not assigned to them', true, 'blocked: ' || sqlerrm);
  end;
  begin
    update public.organisations set owner_type = 'company' where id = private.property_org(p1);
    get diagnostics n = row_count;
    res := res || pg_temp.r('D6 A manager cannot change the landlord''s owner type', n = 0, n || ' rows');
  exception when others then res := res || pg_temp.r('D6 A manager cannot change the landlord''s owner type', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  update public.organisations set owner_type = 'company' where id = v_org;
  get diagnostics n = row_count;
  res := res || pg_temp.r('D7 The lead owner can set "company" as owner type', n = 1, n || ' rows');

  -- E. Homeowners add their own home
  perform pg_temp.admin(); perform pg_temp.login(grainne);
  select m.organisation_id into v_org from public.organisation_members m where m.profile_id = grainne;
  insert into public.properties (organisation_id, address_line1, postcode, property_type, heating_fuel, bedrooms)
  values (v_org, '9 Second Home Road', 'BT6 9AA', 'house', 'oil', 3);
  get diagnostics n = row_count;
  res := res || pg_temp.r('E1 A homeowner can add their own home', n = 1, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(grainne);
    update public.properties set bedrooms = 99 where organisation_id = v_org;
    res := res || pg_temp.r('E2 Bedrooms must be a sensible number (0-50)', false, 'updated');
  exception when others then res := res || pg_temp.r('E2 Bedrooms must be a sensible number (0-50)', true, 'blocked: ' || sqlerrm);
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
