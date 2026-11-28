-- =============================================================================
-- Beyond DIY - TESTS for Part 9 (verification steps and workers)
-- Run after schema-part-9.sql. All changes are undone. Every row should say PASS.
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
create or replace function pg_temp.accept_job(p_job uuid, p_trade uuid, p_worker uuid) returns void language plpgsql as $$
declare v_code text; v_offer uuid;
begin
  perform pg_temp.admin();
  select job_code into v_code from public.jobs where id = p_job;
  perform pg_temp.login(p_trade);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true, p_worker);
end $$;

do $tests$
declare
  aoife  constant uuid := '00000000-0000-4000-a000-000000000001';
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  orla   constant uuid := '00000000-0000-4000-a000-000000000008';
  nt     constant uuid := 'c0000000-0000-4000-a000-000000000001';   -- new tradesperson
  nw     constant uuid := 'c0000000-0000-4000-a000-000000000002';   -- new worker
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; b boolean; x record; v_biz uuid; v_link uuid; v_job uuid;
begin
  begin
  perform pg_temp.new_user(nt, 'new.trade@example.com', 'Conor Mallon', 'tradesperson');
  perform pg_temp.new_user(nw, 'new.worker@example.com', 'Liam Doyle', 'worker');

  -- A. Submitting steps
  perform pg_temp.login(sean);
  begin
    perform public.submit_verification_step('agreement', '{"only_checked_people":true,"no_subcontracting":true,"rtw_audits":true,"code_of_conduct":true}');
    res := res || pg_temp.r('A1 Tenants are not verified (cannot submit steps)', false, 'submitted');
  exception when others then res := res || pg_temp.r('A1 Tenants are not verified (cannot submit steps)', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(nt);
  begin
    perform public.submit_verification_step('insurance', jsonb_build_object('insurer','Demo Insure','policy_number','PL-1','cover_limit_pence','500000000',
      'starts', current_date - 10, 'ends', current_date + 300), array[nt || '/insurance-1.pdf']);
    res := res || pg_temp.r('A2 Insurance needs the business details first', false, 'submitted');
  exception when others then res := res || pg_temp.r('A2 Insurance needs the business details first', sqlerrm like '%Business and payouts%', 'blocked: ' || sqlerrm);
  end;

  perform public.submit_verification_step('business', '{"business_type":"sole_trader","trading_name":"Mallon Heating","utr":"1234567890","trades":["plumbing","gas"]}');
  select b2.id into v_biz from public.trade_businesses b2 where b2.owner_profile_id = nt;
  select count(*) into n from public.my_verification() m where m.step = 'trade_registration' and m.required;
  res := res || pg_temp.r('A3 Business step creates the business; gas makes a trade registration required', v_biz is not null and n = 1, '');

  begin
    perform public.submit_verification_step('id_selfie', '{"document":"passport"}', array[declan || '/id.jpg', declan || '/selfie.jpg']);
    res := res || pg_temp.r('A4 Files from someone else''s folder are refused', false, 'submitted');
  exception when others then res := res || pg_temp.r('A4 Files from someone else''s folder are refused', true, 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.submit_verification_step('right_to_work', '{"share_code":"bad","date_of_birth":"1990-04-01"}');
    res := res || pg_temp.r('A5 A wrong share code is refused', false, 'submitted');
  exception when others then res := res || pg_temp.r('A5 A wrong share code is refused', true, 'blocked: ' || sqlerrm);
  end;
  perform public.submit_verification_step('right_to_work', '{"share_code":"W4X7Y2Z9P","date_of_birth":"1990-04-01","time_limited":false}');
  begin
    update public.verification_steps set status = 'verified' where profile_id = nt;
    res := res || pg_temp.r('A6 Nobody can mark their own steps verified', false, 'updated');
  exception when others then res := res || pg_temp.r('A6 Nobody can mark their own steps verified', true, 'blocked: ' || sqlerrm);
  end;
  begin
    perform private.review_step(nt, 'right_to_work', true);
    res := res || pg_temp.r('A7 Only Beyond DIY can review (not from the app)', false, 'reviewed');
  exception when others then res := res || pg_temp.r('A7 Only Beyond DIY can review (not from the app)', true, 'blocked: ' || sqlerrm);
  end;
  perform public.submit_verification_step('agreement', '{"only_checked_people":true,"no_subcontracting":true,"rtw_audits":true,"code_of_conduct":true}');
  select status into t from public.verification_steps where profile_id = nt and step = 'agreement';
  res := res || pg_temp.r('A8 Signing the agreement needs no review', t = 'verified', t);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  select count(*) into n from public.verification_steps where profile_id = nt;
  res := res || pg_temp.r('A9 Another tradesperson cannot see someone''s documents', n = 0, n::text);

  -- B. Review and becoming verified
  perform pg_temp.admin(); perform pg_temp.login(nt);
  perform public.submit_verification_step('id_selfie', '{"document":"passport"}', array[nt || '/id-front.jpg', nt || '/selfie.jpg']);
  perform public.submit_verification_step('insurance', jsonb_build_object('insurer','Demo Insure','policy_number','PL-1','cover_limit_pence','500000000',
      'starts', current_date - 10, 'ends', current_date + 300), array[nt || '/insurance-1.pdf']);
  perform public.submit_verification_step('trade_registration', jsonb_build_object('scheme','gas_safe','number','5559876','expires_on', current_date + 200),
      array[nt || '/gas-card.jpg']);
  perform public.submit_verification_step('criminal_record', jsonb_build_object('issued_on', current_date - 20, 'shared', true));

  perform pg_temp.admin();
  perform private.review_step(nt, 'id_selfie', true, 'ID matches selfie');
  perform private.review_step(nt, 'right_to_work', true, 'Share code checked');
  perform private.review_step(nt, 'insurance', true);
  perform private.review_step(nt, 'business', true, 'Business details checked');
  t := private.review_step(nt, 'trade_registration', true);
  res := res || pg_temp.r('B1 Not verified until every required step is verified', t <> 'verified', t);
  t := private.review_step(nt, 'criminal_record', true, 'AccessNI basic seen');
  b := private.business_is_live(v_biz) and private.has_trade_credentials(v_biz, 'gas');
  res := res || pg_temp.r('B2 After the last step: account and business verified, gas credentials valid', t = 'verified' and b, t);

  select details ? 'share_code' or details ? 'date_of_birth' into b from public.verification_steps where profile_id = nt and step = 'right_to_work';
  select count(*) into n from public.right_to_work_checks where subject_profile_id = nt and result = 'pass';
  res := res || pg_temp.r('B3 Right to work: outcome recorded, share code and date of birth removed', not b and n = 1, n::text);

  perform pg_temp.login(nt);
  update public.trade_businesses set is_available = true where id = v_biz;
  perform public.submit_verification_step('insurance', jsonb_build_object('insurer','New Insure','policy_number','PL-2','cover_limit_pence','200000000',
      'starts', current_date, 'ends', current_date + 365), array[nt || '/insurance-2.pdf']);
  perform pg_temp.admin();
  select v.status::text || ' / ' || b2.is_available::text into t
  from public.account_verifications v join public.trade_businesses b2 on b2.owner_profile_id = v.profile_id where v.profile_id = nt;
  res := res || pg_temp.r('B4 Changing insurance sends the account back to review and stops jobs', t = 'in_review / false', t);
  perform private.review_step(nt, 'insurance', true);

  begin
    perform pg_temp.login(nt);
    perform public.submit_verification_step('criminal_record', jsonb_build_object('issued_on', current_date - 400, 'shared', true));
    res := res || pg_temp.r('B5 An old criminal record certificate is refused', false, 'submitted');
  exception when others then res := res || pg_temp.r('B5 An old criminal record certificate is refused', true, 'blocked: ' || sqlerrm);
  end;

  -- C. Workers
  perform pg_temp.admin(); perform pg_temp.login(declan);
  v_link := public.invite_worker_details('new.worker@example.com', 'Liam Doyle', 'employee', true);
  begin
    perform public.invite_worker_details('new.worker@example.com', 'Liam Doyle', 'employee', true);
    res := res || pg_temp.r('C1 The same email can''t be invited twice', false, 'invited');
  exception when others then res := res || pg_temp.r('C1 The same email can''t be invited twice', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(nw);
  perform public.respond_to_worker_invite(v_link, true);
  begin
    perform public.submit_verification_step('insurance', jsonb_build_object('insurer','X','policy_number','Y','cover_limit_pence','200000000',
      'starts', current_date, 'ends', current_date + 30), array[nw || '/i.pdf']);
    res := res || pg_temp.r('C2 Workers don''t submit insurance (the business covers it)', false, 'submitted');
  exception when others then res := res || pg_temp.r('C2 Workers don''t submit insurance (the business covers it)', true, 'blocked: ' || sqlerrm);
  end;
  select count(*) into n from public.my_verification() m where m.step = 'trade_registration' and m.required;
  res := res || pg_temp.r('C3 A worker who does gas work needs their own Gas Safe registration', n = 1, n::text);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  select * into x from public.my_team() m where m.link_id = v_link;
  res := res || pg_temp.r('C4 The owner sees the worker and that they are not verified yet', x.name = 'Liam Doyle' and not x.verified and x.link_status = 'active', x.name);
  perform pg_temp.admin(); perform pg_temp.login(orla);
  select count(*) into n from public.my_team() m where m.link_id = v_link;
  res := res || pg_temp.r('C5 Another business cannot see this team', n = 0, n::text);

  -- A gas job: the worker is verified but has no Gas Safe registration yet
  perform pg_temp.admin();
  update public.account_verifications set status = 'verified' where profile_id = nw;
  perform pg_temp.login(aoife);
  select r2.job_id into v_job from public.report_issue(p1, null, 'gas', 'Gas boiler needs its annual service.') r2;
  begin
    perform pg_temp.accept_job(v_job, declan, nw);
    res := res || pg_temp.r('C6 A worker without their own Gas Safe registration cannot attend a gas job', false, 'accepted');
  exception when others then res := res || pg_temp.r('C6 A worker without their own Gas Safe registration cannot attend a gas job', sqlerrm like '%Gas Safe%', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin();
  insert into public.verification_steps (profile_id, step, status, details) values (nw, 'trade_registration', 'verified', '{"scheme":"gas_safe","number":"7654321"}');
  perform pg_temp.accept_job(v_job, declan, nw);
  perform pg_temp.admin();
  select assigned_worker_id = nw into b from public.jobs where id = v_job;
  res := res || pg_temp.r('C7 With a verified Gas Safe registration, the worker can attend', b, '');
  perform pg_temp.login(aoife);
  select attendee_name into t from public.job_tradesperson(v_job);
  res := res || pg_temp.r('C8 The customer is shown exactly who is coming (the worker)', t = 'Liam D.', t);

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
