-- =============================================================================
-- Beyond DIY - TESTS for Part 1 (sign-up consent and the app's tenant join path)
-- Run after schema-part-1.sql. All changes are undone. Every row should say PASS.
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
  sean    constant uuid := '00000000-0000-4000-a000-000000000004';
  mairead constant uuid := '00000000-0000-4000-a000-000000000012';
  t4      constant uuid := '30000000-0000-4000-a000-000000000004';
  res text[] := '{}';
  n int; t text; x record; v_code text; v_id uuid := gen_random_uuid();
begin
  begin
  perform pg_temp.admin();

  -- P1: no consent, no account
  begin
    insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
            'noconsent@example.com', '{"account_type":"owner","full_name":"No Consent"}', now(), now());
    res := res || pg_temp.r('P1 Sign-up without age and privacy consent is refused by the database', false, 'account created');
  exception when others then
    res := res || pg_temp.r('P1 Sign-up without age and privacy consent is refused by the database', sqlerrm like '%consent missing%', sqlerrm);
  end;

  -- P2: with consent, versions are recorded
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', 'newowner@example.com',
          '{"account_type":"owner","full_name":"New Owner","wants_hmo_tools":"true","confirmed_adult":"true","privacy_notice_version":"draft-2026-11","terms_version":"draft-2026-11"}',
          now(), now());
  select p.confirmed_adult, p.privacy_notice_version, p.wants_hmo_tools into x from public.profiles p where p.id = v_id;
  res := res || pg_temp.r('P2 With consent, the account is created and the versions are recorded',
                          x.confirmed_adult and x.privacy_notice_version = 'draft-2026-11' and x.wants_hmo_tools,
                          x.privacy_notice_version);
  select count(*) into n from public.organisation_members m where m.profile_id = v_id and m.is_lead;
  res := res || pg_temp.r('P3 A new landlord gets their own account (organisation) as lead owner', n = 1, n || ' rows');

  -- P4: consent cannot be edited through the app
  begin
    perform pg_temp.login(v_id);
    update public.profiles set privacy_notice_version = 'fake' where id = v_id;
    res := res || pg_temp.r('P4 People cannot change their recorded consent', false, 'updated');
  exception when others then res := res || pg_temp.r('P4 People cannot change their recorded consent', true, 'blocked: ' || sqlerrm);
  end;

  -- P5: people CAN update their own name (used by the Account screen later)
  perform pg_temp.admin(); perform pg_temp.login(v_id);
  update public.profiles set full_name = 'New Owner Renamed' where id = v_id;
  get diagnostics n = row_count;
  res := res || pg_temp.r('P5 People can update their own name', n = 1, n || ' rows');

  -- P6-P8: the exact tenant join path the app uses
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select c.code into v_code from public.create_tenant_invite(t4) c;
  perform pg_temp.admin(); perform pg_temp.login(mairead);
  select r.ok into x from public.redeem_tenant_invite(lower(substr(v_code, 1, 4) || '-' || substr(v_code, 5))) r;
  res := res || pg_temp.r('P6 Code typed with a dash and lower case (as shown in the app) still works', x.ok, '');

  select p.address_line1, p.pets_allowed into x from public.tenancies t join public.properties p on p.id = t.property_id
  where t.status = 'active' and t.tenant_profile_id = mairead;
  res := res || pg_temp.r('P7 New tenant can read their address and pets rule for step 2', x.address_line1 is not null and x.pets_allowed, coalesce(x.address_line1, 'none'));

  insert into public.tenant_preferences (tenancy_id, best_visit_times, has_pets, pet_details, consent_contact, privacy_notice_version, consented_at)
  values (t4, 'Evenings', true, 'Cat', true, 'draft-2026-11', now())
  on conflict (tenancy_id) do update set best_visit_times = excluded.best_visit_times, has_pets = excluded.has_pets,
    pet_details = excluded.pet_details, consent_contact = excluded.consent_contact,
    privacy_notice_version = excluded.privacy_notice_version, consented_at = excluded.consented_at;
  insert into public.tenant_preferences (tenancy_id, best_visit_times, has_pets, consent_contact, privacy_notice_version, consented_at)
  values (t4, 'Weekends', false, false, 'draft-2026-11', now())
  on conflict (tenancy_id) do update set best_visit_times = excluded.best_visit_times, has_pets = excluded.has_pets;
  select tp.best_visit_times into t from public.tenant_preferences tp where tp.tenancy_id = t4;
  res := res || pg_temp.r('P8 "About your stay" can be saved and saved again (upsert)', t = 'Weekends', t);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    insert into public.tenant_preferences (tenancy_id, best_visit_times) values (t4, 'hacked')
    on conflict (tenancy_id) do update set best_visit_times = excluded.best_visit_times;
    res := res || pg_temp.r('P9 A tenant cannot save preferences for someone else''s tenancy', false, 'saved');
  exception when others then res := res || pg_temp.r('P9 A tenant cannot save preferences for someone else''s tenancy', true, 'blocked: ' || sqlerrm);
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
