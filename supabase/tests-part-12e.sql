-- =============================================================================
-- Beyond DIY - TESTS for Part 12e (all documents for staff; real AI assistant limits)
-- Run after schema-part-12e.sql. All changes are undone. Every row should say PASS.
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

create or replace function pg_temp.accept_job(p_job uuid, p_trade uuid) returns void language plpgsql as $$
declare v_code text; v_offer uuid;
begin
  perform pg_temp.admin();
  select job_code into v_code from public.jobs where id = p_job;
  perform pg_temp.login(p_trade);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);
end $$;
-- Signed in with two-factor (Supabase sets "aal": "aal2" in the token).
create or replace function pg_temp.login_mfa(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

do $tests$
declare
  aoife  constant uuid := '00000000-0000-4000-a000-000000000001';
  erin   constant uuid := '00000000-0000-4000-a000-000000000005';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  declan_biz constant uuid := '50000000-0000-4000-a000-000000000001';
  boss   constant uuid := 'e1000000-0000-4000-a000-000000000001';   -- super admin
  adm    constant uuid := 'e1000000-0000-4000-a000-000000000002';   -- admin
  helper constant uuid := 'e1000000-0000-4000-a000-000000000003';   -- support
  apprentice constant uuid := 'e1000000-0000-4000-a000-000000000004';   -- Declan's worker
  res text[] := '{}';
  n int; t text; b boolean; v jsonb;
begin
  begin
  perform pg_temp.new_user(boss, 'boss12e@beyond-diy.example', 'Beyond Boss', 'manager');
  perform pg_temp.new_user(adm, 'admin12e@beyond-diy.example', 'Case Admin', 'manager');
  perform pg_temp.new_user(helper, 'help12e@beyond-diy.example', 'Help Desk', 'manager');
  perform pg_temp.new_user(apprentice, 'apprentice12e@beyond-diy.example', 'Liam Apprentice', 'worker');
  perform pg_temp.admin();
  update public.profiles set account_type = 'admin' where id in (boss, adm, helper);
  insert into public.staff_members (profile_id, role) values (boss, 'super_admin'), (adm, 'admin'), (helper, 'support');
  update public.app_settings set int_value = 0 where key = 'staff_mfa_required';
  update public.app_settings set int_value = 40 where key = 'assistant_daily_limit';
  -- Declan: an APPROVED right-to-work step and Gas Safe card, plus his business insurance record.
  insert into public.verification_steps (profile_id, step, status, details, files, reviewed_at)
  values (declan, 'right_to_work', 'verified', '{"share_code":"W12345678","date_of_birth":"1985-03-02","time_limited":false}', '{declan/rtw.jpg}', now()),
         (declan, 'trade_registration', 'verified', '{"scheme":"gas_safe","number":"123456"}', '{declan/gas.jpg}', now())
  on conflict (profile_id, step) do update set status = 'verified', details = excluded.details, files = excluded.files;
  insert into public.business_credentials (business_id, kind, reference, expires_on, file_path, status)
  values (declan_biz, 'public_liability_insurance', 'AXA-123', current_date + 200, 'declan/ins.pdf', 'verified')
  on conflict (business_id, kind) do update set reference = excluded.reference, file_path = excluded.file_path;
  update public.worker_links set status = 'ended' where worker_profile_id = apprentice;
  insert into public.worker_links (business_id, worker_profile_id, invited_email, added_via, status)
  values (declan_biz, apprentice, 'apprentice12e@beyond-diy.example', 'tradesperson_invite', 'active');

  -- D. All documents for a person
  perform pg_temp.login(boss);
  v := public.staff_person_documents(declan, 'Checking Gas Safe with the register');
  select count(*) into n from jsonb_array_elements(v -> 'steps') s where s ->> 'status' = 'verified';
  res := res || pg_temp.r('D1 Super admin sees approved documents, not only ones waiting', n >= 2, n || ' approved steps');
  select bool_or(s -> 'details' ->> 'share_code' = 'W12345678') into b from jsonb_array_elements(v -> 'steps') s;
  res := res || pg_temp.r('D2 The full share code is shown, so it can be checked on GOV.UK', b, coalesce(b::text, 'missing'));
  select count(*) into n from jsonb_array_elements(v -> 'credentials') c where c ->> 'reference' = 'AXA-123' and c ->> 'file' = 'declan/ins.pdf';
  res := res || pg_temp.r('D3 Business insurance and its file are listed', n = 1, n || ' found');
  select count(*) into n from jsonb_array_elements(v -> 'team') w where (w ->> 'profile_id')::uuid = apprentice;
  res := res || pg_temp.r('D4 The business''s team is listed, so their documents can be opened too', n = 1, n || ' found');
  perform pg_temp.admin(); perform pg_temp.login(adm);
  v := public.staff_person_documents(apprentice, 'Apprentice on job BD-TEST');
  res := res || pg_temp.r('D5 An admin can see a worker''s documents and their employer', (v -> 'employer' ->> 'business_id')::uuid = declan_biz, coalesce(v -> 'employer' ->> 'trading_name', 'none'));
  perform pg_temp.admin(); perform pg_temp.login(helper);
  begin
    perform public.staff_person_documents(declan, 'Support trying to look');
    res := res || pg_temp.r('D6 Support can''t see ID or right-to-work documents', false, 'opened');
  exception when others then res := res || pg_temp.r('D6 Support can''t see ID or right-to-work documents', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.staff_person_documents(declan, 'Landlord trying to look');
    res := res || pg_temp.r('D7 A landlord can''t see a tradesperson''s documents', false, 'opened');
  exception when others then res := res || pg_temp.r('D7 A landlord can''t see a tradesperson''s documents', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(boss);
  begin
    perform public.staff_person_documents(declan, 'abc');
    res := res || pg_temp.r('D8 A reason is required', false, 'opened');
  exception when others then res := res || pg_temp.r('D8 A reason is required', sqlerrm like 'Write why%', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin();
  select count(*) into n from private.staff_access_log where kind = 'documents' and subject_id = declan and staff_id = boss and reason = 'Checking Gas Safe with the register';
  res := res || pg_temp.r('D9 Every look at someone''s documents is logged with the reason', n = 1, n || ' log entries');
  perform pg_temp.login(boss);
  select count(*) into n from public.staff_access_log(50) l where l.kind = 'documents';
  res := res || pg_temp.r('D10 The super admin''s access log shows document looks', n >= 2, n || ' rows');
  perform pg_temp.admin(); perform pg_temp.login(adm);
  perform public.staff_open_document('verification-evidence', 'declan/rtw.jpg', 'Download to check on GOV.UK');
  perform pg_temp.admin();
  select count(*) into n from private.staff_access_log where kind = 'document' and path = 'declan/rtw.jpg' and staff_id = adm;
  res := res || pg_temp.r('D11 An approved step''s file can still be opened (logged)', n = 1, n || ' log entries');

  -- A. Real AI assistant limits
  perform pg_temp.login(erin);
  b := public.assistant_take_quota();
  res := res || pg_temp.r('A1 A signed-in person can ask the AI', b, b::text);
  perform pg_temp.admin();
  update public.app_settings set int_value = 3 where key = 'assistant_daily_limit';
  perform pg_temp.login(erin);
  perform public.assistant_take_quota(); perform public.assistant_take_quota();
  b := public.assistant_take_quota();
  res := res || pg_temp.r('A2 The daily limit stops more AI questions (fixed answers still work)', not b, 'fourth question allowed: ' || b::text);
  perform pg_temp.admin();
  select questions into n from private.assistant_usage where profile_id = erin;
  res := res || pg_temp.r('A3 Usage never goes past the limit', n = 3, n || ' counted');
  update public.app_settings set int_value = 0 where key = 'assistant_daily_limit';
  perform pg_temp.login(aoife);
  b := public.assistant_take_quota();
  res := res || pg_temp.r('A4 Setting the limit to 0 turns the AI off', not b, b::text);
  perform pg_temp.admin(); perform pg_temp.login_anon();
  begin
    perform public.assistant_take_quota();
    res := res || pg_temp.r('A5 Someone not signed in can''t use the AI', false, 'allowed');
  exception when others then res := res || pg_temp.r('A5 Someone not signed in can''t use the AI', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(erin);
  insert into public.assistant_messages (role, content, responder) values ('assistant', 'Real AI answer', 'model');
  select count(*) into n from public.assistant_messages where responder = 'model';
  res := res || pg_temp.r('A6 Real AI answers can be saved, labelled as AI', n = 1, n || ' saved');
  begin
    insert into public.assistant_messages (profile_id, role, content, responder) values (aoife, 'assistant', 'x', 'model');
    res := res || pg_temp.r('A7 Nobody can write into someone else''s chat', false, 'inserted');
  exception when others then res := res || pg_temp.r('A7 Nobody can write into someone else''s chat', true, 'blocked: ' || sqlerrm);
  end;
  begin
    insert into public.assistant_messages (role, content, responder) values ('assistant', 'x', 'human');
    res := res || pg_temp.r('A8 An answer can''t be labelled as from a person', false, 'inserted');
  exception when others then res := res || pg_temp.r('A8 An answer can''t be labelled as from a person', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(boss);
  perform public.admin_set_setting('assistant_daily_limit', 25);
  perform pg_temp.admin();
  select int_value into n from public.app_settings where key = 'assistant_daily_limit';
  res := res || pg_temp.r('A9 The super admin can change the daily AI limit', n = 25, n::text);
  perform pg_temp.login(boss);
  begin
    perform public.admin_set_setting('assistant_daily_limit', 501);
    res := res || pg_temp.r('A10 The daily AI limit can''t be set above 500', false, 'saved');
  exception when others then res := res || pg_temp.r('A10 The daily AI limit can''t be set above 500', sqlerrm like 'Between 0 and 500%', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(adm);
  begin
    perform public.admin_set_setting('assistant_daily_limit', 100);
    res := res || pg_temp.r('A11 An admin (not super admin) can''t change the AI limit', false, 'saved');
  exception when others then res := res || pg_temp.r('A11 An admin (not super admin) can''t change the AI limit', sqlstate = '42501', 'blocked: ' || sqlerrm);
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
