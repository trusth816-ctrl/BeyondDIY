-- =============================================================================
-- Beyond DIY - TESTS for Part 4 (tenant invites, tenant profile, pets rule)
-- Run after schema-part-4.sql. All changes are undone. Every row should say PASS.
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
  niamh   constant uuid := '00000000-0000-4000-a000-000000000003';
  sean    constant uuid := '00000000-0000-4000-a000-000000000004';
  tomas   constant uuid := '00000000-0000-4000-a000-000000000006';
  mairead constant uuid := '00000000-0000-4000-a000-000000000012';
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  p2 constant uuid := '10000000-0000-4000-a000-000000000002';
  room4 constant uuid := '20000000-0000-4000-a000-000000000004';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  t1 constant uuid := '30000000-0000-4000-a000-000000000001';
  t4 constant uuid := '30000000-0000-4000-a000-000000000004';
  res text[] := '{}';
  n int; b boolean; t text; v_ten uuid; v_code text; x record;
begin
  begin

  -- A. A manager invites a tenant to a room in a property assigned to them
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  insert into public.tenancies (property_id, room_id, household_label, occupants, start_date)
  values (p1, room4, 'Room 4 household', 1, current_date + 3) returning id into v_ten;
  insert into public.tenancy_safe_access_notes (tenancy_id, notes) values (v_ten, 'Needs help leaving the building quickly.');
  select c.code into v_code from public.create_tenant_invite(v_ten) c;
  res := res || pg_temp.r('A1 An assigned manager can invite a tenant to a vacant room', v_code is not null, '');

  begin
    insert into public.tenancies (property_id, room_id, household_label, start_date) values (p2, null, 'Sneaky', current_date);
    res := res || pg_temp.r('A2 A manager cannot invite tenants to properties not assigned to them', false, 'inserted');
  exception when others then res := res || pg_temp.r('A2 A manager cannot invite tenants to properties not assigned to them', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    insert into public.tenancies (property_id, room_id, household_label, start_date) values (p1, null, 'Friend', current_date);
    res := res || pg_temp.r('A3 Tenants cannot create tenancies', false, 'inserted');
  exception when others then res := res || pg_temp.r('A3 Tenants cannot create tenancies', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    insert into public.tenancies (property_id, room_id, household_label, start_date) values (p1, room1, 'Double booking', current_date);
    res := res || pg_temp.r('A4 A room with a current tenant cannot be let again', false, 'inserted');
  exception when others then res := res || pg_temp.r('A4 A room with a current tenant cannot be let again', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    insert into public.tenancy_safe_access_notes (tenancy_id, notes) values (t4, repeat('x', 501));
    res := res || pg_temp.r('A5 Safe-access notes are kept brief (500 characters max)', false, 'inserted');
  exception when others then res := res || pg_temp.r('A5 Safe-access notes are kept brief (500 characters max)', true, 'blocked: ' || sqlerrm);
  end;

  -- B. Cancelling an invite: the code stops working at once
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  update public.tenancies set status = 'ended' where id = v_ten;
  perform pg_temp.admin();
  select count(*) into n from public.tenant_invites where tenancy_id = v_ten and revoked_at is not null;
  select end_date is not null into b from public.tenancies where id = v_ten;
  res := res || pg_temp.r('B1 Cancelling the tenancy revokes its unused code and sets an end date', n = 1 and b, n || ' revoked');

  perform pg_temp.login(mairead);
  select r.ok into b from public.redeem_tenant_invite(v_code) r;
  res := res || pg_temp.r('B2 A cancelled code cannot be used', not b, '');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.create_tenant_invite(v_ten);
    res := res || pg_temp.r('B3 No new code can be made for an ended tenancy', false, 'created');
  exception when others then res := res || pg_temp.r('B3 No new code can be made for an ended tenancy', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    update public.tenancies set status = 'awaiting_tenant' where id = v_ten;
    res := res || pg_temp.r('B4 An ended tenancy cannot be reopened', false, 'reopened');
  exception when others then res := res || pg_temp.r('B4 An ended tenancy cannot be reopened', true, 'blocked: ' || sqlerrm);
  end;

  -- C. Removing a tenant: they lose access straight away; the room is free again
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  update public.tenancies set status = 'ended' where id = t1;
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.properties;
  res := res || pg_temp.r('C1 A removed tenant can no longer see the property', n = 0, n || ' properties');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  insert into public.tenancies (property_id, room_id, household_label, start_date) values (p1, room1, 'New Room 1 household', current_date + 14);
  get diagnostics n = row_count;
  res := res || pg_temp.r('C2 After removing a tenant, the room can be let again', n = 1, '');

  -- D. Tenant profile and the pets rule
  perform pg_temp.admin(); perform pg_temp.login(tomas);
  insert into public.tenant_preferences (tenancy_id, best_visit_times, consent_contact, privacy_notice_version, consented_at)
  values ('30000000-0000-4000-a000-000000000003', 'Evenings', true, 'draft-2026-11', now())
  on conflict (tenancy_id) do update set best_visit_times = excluded.best_visit_times;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select tp.best_visit_times into t from public.tenant_preferences tp where tp.tenancy_id = '30000000-0000-4000-a000-000000000003';
  res := res || pg_temp.r('D1 A tenant updates their visit times; the landlord sees them', t = 'Evenings', coalesce(t, 'none'));

  -- Pets allowed at the flat: tenant records a cat, then the landlord stops allowing pets
  perform pg_temp.admin();
  update public.tenancies set tenant_profile_id = mairead, status = 'active' where id = t4;
  perform pg_temp.login(mairead);
  insert into public.tenant_preferences (tenancy_id, has_pets, pet_details) values (t4, true, 'Cat');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  update public.properties set pets_allowed = false where id = p2;
  select count(*) into n from public.pets_rule_conflicts(p2);
  res := res || pg_temp.r('D2 The landlord is told when a tenant has a pet the rules no longer allow', n = 1, n || ' conflicts');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(niamh);
    perform public.pets_rule_conflicts(p2);
    res := res || pg_temp.r('D3 Only people managing the property can check the pets rule', false, 'ran');
  exception when others then res := res || pg_temp.r('D3 Only people managing the property can check the pets rule', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(mairead);
    update public.tenant_preferences set pet_details = 'Two cats' where tenancy_id = t4;
    res := res || pg_temp.r('D4 With pets no longer allowed, the tenant cannot keep editing a pet in', false, 'updated');
  exception when others then res := res || pg_temp.r('D4 With pets no longer allowed, the tenant cannot keep editing a pet in', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(mairead);
  update public.tenant_preferences set has_pets = false where tenancy_id = t4;
  select tp.pet_details into t from public.tenant_preferences tp where tp.tenancy_id = t4;
  res := res || pg_temp.r('D5 Removing the pet clears the pet details', t is null, coalesce(t, 'cleared'));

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
