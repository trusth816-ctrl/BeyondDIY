-- =============================================================================
-- Beyond DIY - TESTS for Part 12a (staff roles, two-factor, concerns, auto-pause, suspensions)
-- Run after schema-part-12.sql. All changes are undone. Every row should say PASS.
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
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  erin   constant uuid := '00000000-0000-4000-a000-000000000005';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  declan_biz constant uuid := '50000000-0000-4000-a000-000000000001';
  boss   constant uuid := 'e0000000-0000-4000-a000-000000000001';   -- super admin
  helper constant uuid := 'e0000000-0000-4000-a000-000000000002';   -- support
  fake   constant uuid := 'e0000000-0000-4000-a000-000000000003';   -- 'admin' account type but not staff
  newbie constant uuid := 'e0000000-0000-4000-a000-000000000004';   -- signs up to become staff
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; b boolean; x record; v_issue uuid; v_job uuid; v_c1 uuid; v_c uuid; v_s uuid; v jsonb;
begin
  begin
  perform pg_temp.new_user(boss, 'boss@beyond-diy.example', 'Beyond Boss', 'manager');
  perform pg_temp.new_user(helper, 'help@beyond-diy.example', 'Help Desk', 'manager');
  perform pg_temp.new_user(fake, 'fake@beyond-diy.example', 'Not Staff', 'manager');
  perform pg_temp.new_user(newbie, 'newbie@beyond-diy.example', 'New Starter', 'manager');
  perform pg_temp.admin();
  update public.profiles set account_type = 'admin' where id in (boss, helper, fake);
  insert into public.staff_members (profile_id, role) values (boss, 'super_admin'), (helper, 'support');
  update public.app_settings set int_value = 0 where key = 'video_triage_required';
  -- Start clean, whatever happened during manual testing (everything here is undone at the end):
  -- nobody paused, no open reports, no daily report limit in the way, and Declan is the only plumber available.
  update public.account_suspensions set lifted_at = now(), lift_reason = 'Test setup' where lifted_at is null;
  update public.concerns set status = 'resolved', outcome = 'no_action', outcome_note = 'Test setup', resolved_at = now()
  where status <> 'resolved';
  update public.concerns set created_at = created_at - interval '2 days' where reporter_id in (sean, declan, erin);
  update public.jobs set safety_flag_concern_id = null where safety_flag_concern_id is not null;
  update public.app_settings set int_value = 100 where key = 'concerns_per_day';
  update public.app_settings set int_value = 1 where key = 'not_on_list_mode';
  update public.app_settings set int_value = 120 where key = 'who_came_minutes';
  update public.app_settings set int_value = 7 where key = 'auto_pause_window_days';
  update public.app_settings set int_value = 2 where key = 'false_reports_before_block';
  update public.concerns set outcome = 'no_action' where outcome = 'false_report' and reporter_id = sean;
  update public.trade_businesses set is_available = (id = declan_biz);

  -- S. Staff roles and two-factor
  perform pg_temp.login(boss);
  select role into t from public.staff_me();
  res := res || pg_temp.r('S1 A super admin is recognised', t = 'super_admin', coalesce(t, 'none'));
  perform pg_temp.admin(); perform pg_temp.login(fake);
  begin
    perform * from public.staff_overview();
    res := res || pg_temp.r('S2 An admin account without a staff role can''t open the dashboard', false, 'opened');
  exception when others then res := res || pg_temp.r('S2 An admin account without a staff role can''t open the dashboard', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform * from public.staff_concerns();
    res := res || pg_temp.r('S3 A landlord can''t read concerns', false, 'read');
  exception when others then res := res || pg_temp.r('S3 A landlord can''t read concerns', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin();
  update public.app_settings set int_value = 1 where key = 'staff_mfa_required';
  perform pg_temp.login(boss);
  select * into x from public.staff_me();
  begin
    perform * from public.staff_overview();
    res := res || pg_temp.r('S4 With two-factor on, a password alone isn''t enough', false, 'opened');
  exception when others then res := res || pg_temp.r('S4 With two-factor on, a password alone isn''t enough', sqlstate = '42501' and x.mfa_required and not x.mfa_done, 'blocked: ' || sqlerrm);
  end;
  begin
    perform * from public.admin_plans();
    res := res || pg_temp.r('S5 Part 11 price changes also need two-factor', false, 'opened');
  exception when others then res := res || pg_temp.r('S5 Part 11 price changes also need two-factor', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login_mfa(boss);
  select count(*) into n from public.staff_overview();
  res := res || pg_temp.r('S6 After two-factor, the dashboard opens', n = 1, n || ' row');
  begin
    perform public.admin_set_setting('staff_mfa_required', 0);
    res := res || pg_temp.r('S7 Two-factor can''t be switched off from the app', false, 'switched off');
  exception when others then res := res || pg_temp.r('S7 Two-factor can''t be switched off from the app', sqlerrm like 'Two-factor can only be changed in the SQL editor%', 'blocked: ' || sqlerrm);
  end;

  -- C. Concerns and auto-pause (two-factor stays on; staff sign in with it from here)
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Kitchen tap is loose and drips.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.accept_job(v_job, declan);

  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    perform public.submit_concern('not_on_list', v_job, 'Someone I did not expect came to the flat.', false, '{}');
    res := res || pg_temp.r('C1 Someone not on the job can''t report it (or pause the trade)', false, 'sent');
  exception when others then res := res || pg_temp.r('C1 Someone not on the job can''t report it (or pause the trade)', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.submit_concern('safety', v_job, 'Photo test for the folder rule here.', false, array[aoife::text || '/x.jpg']);
    res := res || pg_temp.r('C2 Photos must be the reporter''s own uploads', false, 'sent');
  exception when others then res := res || pg_temp.r('C2 Photos must be the reporter''s own uploads', sqlerrm like 'Those photos couldn''t be attached%', 'blocked: ' || sqlerrm);
  end;
  v_c1 := public.submit_concern('safety', v_job, 'The man who came was threatening and would not leave.', true, array[sean::text || '/door.jpg']);
  perform pg_temp.admin();
  select c.paused and c.priority = 'urgent' into b from public.concerns c where c.id = v_c1;
  res := res || pg_temp.r('C3 Feeling unsafe or harassed pauses the tradesperson at once (urgent)', b and not private.business_is_live(declan_biz), 'paused ' || b::text);
  select (safety_flag_concern_id = v_c1) into b from public.jobs where id = v_job;
  res := res || pg_temp.r('C4 The booked job is flagged, not cancelled', coalesce(b, false), coalesce(b::text, 'no flag'));
  perform pg_temp.login(declan);
  select * into x from public.my_suspension();
  res := res || pg_temp.r('C5 The tradesperson sees a neutral message without the reporter''s name',
    x.kind = 'pause' and x.message like 'Your account is paused while we look into a report%' and x.message not like '%Sean%', coalesce(x.message, 'none'));
  perform pg_temp.admin(); perform pg_temp.login(sean);
  v_c := public.submit_concern('behaviour', v_job, 'He was rude on the phone before arriving.', false, '{}');
  perform pg_temp.admin();
  select c.paused or c.priority = 'urgent' into b from public.concerns c where c.id = v_c;
  res := res || pg_temp.r('C6 A behaviour report doesn''t pause anyone (normal priority)', not b, 'paused/urgent ' || b::text);
  perform pg_temp.login(sean);
  v_c := public.submit_concern('safety', v_job, 'He left the boiler casing off after the visit.', false, '{}');
  perform pg_temp.admin();
  select c.priority = 'urgent' and not c.paused into b from public.concerns c where c.id = v_c;
  res := res || pg_temp.r('C7 Safety without "I felt unsafe" goes to the urgent queue without a pause', b, b::text);
  update public.app_settings set int_value = 3 where key = 'concerns_per_day';
  perform pg_temp.login(sean);
  begin
    perform public.submit_concern('fraud', v_job, 'A fourth report in one day should be held.', false, '{}');
    res := res || pg_temp.r('C8 Too many reports in a day are refused, pointing to 999', false, 'sent');
  exception when others then res := res || pg_temp.r('C8 Too many reports in a day are refused, pointing to 999', sqlerrm like '%call 999%', 'blocked: ' || sqlerrm);
  end;

  -- T. Choosing who it's about
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.my_concern_targets() t where t.job_id = v_job and t.side = 'customer' and t.title like 'Moore Plumbing%';
  perform pg_temp.admin(); perform pg_temp.login(erin);
  select count(*) + n * 10 into n from public.my_concern_targets() t where t.job_id = v_job;
  res := res || pg_temp.r('T1 The tenant sees their job and its tradesperson to choose; another tenant doesn''t', n = 10, n::text);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select tg.title into t from public.my_concern_targets() tg where tg.job_id = v_job;
  v_c := public.submit_concern('behaviour', v_job, 'The tenant was abusive when I arrived.', false, '{}');
  perform pg_temp.admin();
  select (c.subject_profile_id = sean and c.subject_business_id is null and not c.paused) into b from public.concerns c where c.id = v_c;
  res := res || pg_temp.r('T2 A tradesperson can report the customer on their job (never pauses anyone)', b and t like 'Customer: Sean%', coalesce(t, 'none'));
  update public.concerns set status = 'resolved', outcome = 'no_action', outcome_note = 'Test tidy-up', resolved_at = now() where id = v_c;

  -- V. Reporters see their own report, and whether it paused someone
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select (m.paused and m.about = 'Moore Plumbing & Heating') into b from public.my_concerns() m where m.id = v_c1;
  select count(*) into n from public.my_concern_detail(v_c1) d where d.still_paused and d.details like 'The man who came%';
  res := res || pg_temp.r('V1 The reporter sees their report, who it''s about and that the trade was paused', b and n = 1, coalesce(b::text, 'none') || ' ' || n);
  perform pg_temp.admin(); perform pg_temp.login(erin);
  select count(*) into n from public.my_concern_detail(v_c1);
  res := res || pg_temp.r('V2 Nobody else can open someone''s report', n = 0, n || ' rows');

  -- R. Staff decide
  perform pg_temp.admin(); perform pg_temp.login_mfa(helper);
  select count(*) into n from public.staff_concerns('not_resolved');
  begin
    perform public.staff_resolve_concern(v_c1, 'restored', 'Support should not be able to do this.');
    res := res || pg_temp.r('R1 Support can read concerns but not close them', false, 'closed');
  exception when others then res := res || pg_temp.r('R1 Support can read concerns but not close them', sqlstate = '42501' and n = 3, n || ' open; blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login_mfa(boss);
  begin
    perform public.staff_resolve_concern(v_c1, 'restored', '');
    res := res || pg_temp.r('R2 Closing a concern needs a reason', false, 'closed');
  exception when others then res := res || pg_temp.r('R2 Closing a concern needs a reason', sqlerrm like 'Write why%', 'blocked: ' || sqlerrm);
  end;
  perform public.staff_add_concern_note(v_c1, 'Called the landlord; the visitor was Declan''s apprentice, on the list since today.');
  perform public.staff_resolve_concern(v_c1, 'restored', 'Checked with the business: approved worker, list was out of date.');
  perform pg_temp.admin();
  select safety_flag_concern_id is null into b from public.jobs where id = v_job;
  res := res || pg_temp.r('R3 Restoring lifts the pause and clears the job flag', private.business_is_live(declan_biz) and b, 'live ' || private.business_is_live(declan_biz)::text);

  -- W. "Who came?" for "someone not on the list" (asks first; pauses only if unanswered or not verified)
  update public.app_settings set int_value = 100 where key = 'concerns_per_day';
  perform pg_temp.login(sean);
  v_c := public.submit_concern('not_on_list', v_job, 'The person who came was not the one in the app.', false, '{}');
  perform pg_temp.admin();
  select (not c.paused and c.who_came_due_at > now()) into b from public.concerns c where c.id = v_c;
  res := res || pg_temp.r('W1 "Not on the list" asks who came instead of pausing', b and private.business_is_live(declan_biz), coalesce(b::text, 'none'));
  select (safety_flag_concern_id = v_c) into b from public.jobs where id = v_job;
  perform pg_temp.login(sean);
  select who_came into t from public.my_concerns() m where m.id = v_c;
  res := res || pg_temp.r('W2 The job is flagged and the reporter sees "asked"', coalesce(b, false) and t = 'asked', coalesce(t, 'none'));
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.answer_who_came(v_c, declan);
    res := res || pg_temp.r('W3 Only the business owner can answer', false, 'answered');
  exception when others then res := res || pg_temp.r('W3 Only the business owner can answer', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select count(*) into n from public.my_who_came_requests() w where w.concern_id = v_c;
  begin
    perform public.answer_who_came(v_c, sean);
    res := res || pg_temp.r('W4 They can only name someone on their verified team', false, 'answered');
  exception when others then res := res || pg_temp.r('W4 They can only name someone on their verified team', n = 1 and sqlerrm like 'Choose someone from your verified team%', 'blocked: ' || sqlerrm);
  end;
  t := public.answer_who_came(v_c, declan);
  perform pg_temp.admin();
  select safety_flag_concern_id is null into b from public.jobs where id = v_job;
  res := res || pg_temp.r('W5 Naming a verified team member clears it (no pause, flag removed)', t = 'cleared' and b and private.business_is_live(declan_biz), t);
  select status into t from public.concerns where id = v_c;
  res := res || pg_temp.r('W6 The report stays with staff to review', t = 'open', t);

  perform pg_temp.login(sean);
  v_c := public.submit_concern('not_on_list', v_job, 'Again someone different turned up today.', false, '{}');
  perform pg_temp.admin(); perform pg_temp.login(declan);
  t := public.answer_who_came(v_c, null);
  perform pg_temp.admin();
  res := res || pg_temp.r('W7 "Someone not on this list" pauses the business', t = 'paused' and not private.business_is_live(declan_biz), t);
  update public.account_suspensions set lifted_at = now(), lift_reason = 'Test tidy-up' where concern_id = v_c and lifted_at is null;
  update public.concerns set status = 'resolved', outcome = 'no_action', outcome_note = 'Test tidy-up', resolved_at = now() where id = v_c;

  perform pg_temp.login(sean);
  v_c := public.submit_concern('not_on_list', v_job, 'A stranger again, no idea who he was.', false, '{}');
  perform pg_temp.admin();
  update public.concerns set who_came_due_at = now() - interval '1 minute' where id = v_c;   -- the 2 hours have passed
  perform pg_temp.login(declan);
  select * into x from public.my_suspension();
  res := res || pg_temp.r('W8 No answer in time pauses them, and they''re told how to fix it',
    not private.business_is_live(declan_biz) and x.message like '%Answer "Who came?" on your Jobs screen%', coalesce(x.message, 'none'));
  t := public.answer_who_came(v_c, declan);
  perform pg_temp.admin();
  res := res || pg_temp.r('W9 Answering late with a verified team member unpauses them', t = 'cleared' and private.business_is_live(declan_biz), t);
  update public.concerns set status = 'resolved', outcome = 'no_action', outcome_note = 'Test tidy-up', resolved_at = now() where reporter_id = sean and status <> 'resolved' and id <> v_c1;

  update public.app_settings set int_value = 2 where key = 'not_on_list_mode';
  perform pg_temp.login(sean);
  v_c := public.submit_concern('not_on_list', v_job, 'Mode two: this should pause straight away.', false, '{}');
  perform pg_temp.admin();
  select c.paused into b from public.concerns c where c.id = v_c;
  res := res || pg_temp.r('W10 Super admin can switch "not on the list" to pause at once', b and not private.business_is_live(declan_biz), coalesce(b::text, 'none'));
  update public.account_suspensions set lifted_at = now(), lift_reason = 'Test tidy-up' where concern_id = v_c and lifted_at is null;
  update public.concerns set status = 'resolved', outcome = 'no_action', outcome_note = 'Test tidy-up', resolved_at = now() where id = v_c;
  update public.app_settings set int_value = 1 where key = 'not_on_list_mode';
  update public.jobs set safety_flag_concern_id = null where id = v_job;

  -- Two reports judged false: that person's reports stop pausing people.
  update public.app_settings set int_value = 100 where key = 'concerns_per_day';
  update public.concerns set status = 'resolved', outcome = 'false_report', outcome_note = 'Test: judged false', resolved_at = now()
  where reporter_id = sean and id <> v_c1;
  perform pg_temp.login(sean);
  v_c := public.submit_concern('safety', v_job, 'Another visit where I felt unsafe, honestly.', true, '{}');
  perform pg_temp.admin();
  select c.paused into b from public.concerns c where c.id = v_c;
  res := res || pg_temp.r('R4 After repeated false reports, a report no longer pauses anyone', not b and private.business_is_live(declan_biz), 'paused ' || b::text);

  -- U. Suspending a person
  perform pg_temp.login_mfa(boss);
  begin
    perform public.staff_suspend(boss, null, 'Testing self suspension here', null);
    res := res || pg_temp.r('U1 Staff can''t suspend themselves', false, 'suspended');
  exception when others then res := res || pg_temp.r('U1 Staff can''t suspend themselves', sqlerrm like 'You can''t suspend yourself%', 'blocked: ' || sqlerrm);
  end;
  v_s := public.staff_suspend(sean, null, 'Abusive messages to the tradesperson (test).', null);
  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.report_issue(p1, room1, 'plumbing', 'Trying to report while suspended.');
    res := res || pg_temp.r('U2 A suspended person can''t report problems', false, 'reported');
  exception when others then res := res || pg_temp.r('U2 A suspended person can''t report problems', sqlerrm like 'Your account is paused%', 'blocked: ' || sqlerrm);
  end;
  perform public.request_suspension_review('I think there was a misunderstanding, please call me.');
  begin
    perform public.request_suspension_review('Asking a second time straight away.');
    res := res || pg_temp.r('U3 One review request at a time', false, 'sent twice');
  exception when others then res := res || pg_temp.r('U3 One review request at a time', sqlerrm like 'You have already asked%', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login_mfa(boss);
  select appeal into t from public.staff_suspensions() s where s.id = v_s;
  perform public.staff_lift_suspension(v_s, 'Spoke to Sean; agreed to keep messages polite.');
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.my_suspension();
  res := res || pg_temp.r('U4 Staff see the review request; lifting restores the account', t like 'I think there was%' and n = 0, coalesce(t, 'no appeal') || ', ' || n);

  -- D. Documents and look-up
  perform pg_temp.admin(); perform pg_temp.login_mfa(helper);
  begin
    perform public.staff_open_document('verification-evidence', declan::text || '/rtw.pdf', 'Checking right to work for a call');
    res := res || pg_temp.r('D1 Support can''t open ID or right-to-work documents', false, 'opened');
  exception when others then res := res || pg_temp.r('D1 Support can''t open ID or right-to-work documents', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.staff_person_detail(sean, '');
    res := res || pg_temp.r('D2 Opening someone''s details needs a reason', false, 'opened');
  exception when others then res := res || pg_temp.r('D2 Opening someone''s details needs a reason', sqlerrm like 'Write why%', 'blocked: ' || sqlerrm);
  end;
  v := public.staff_person_detail(sean, 'Sean phoned support about his report');
  perform pg_temp.admin();
  select count(*) into n from private.staff_access_log where staff_id = helper and kind = 'person' and subject_id = sean;
  res := res || pg_temp.r('D3 Opening details shows them and records who and why', v ->> 'full_name' = 'Sean Doherty' and n = 1, n || ' log row');
  perform pg_temp.login_mfa(helper);
  select count(*) into n from public.staff_search('doherty') s where s.kind = 'person';
  res := res || pg_temp.r('D4 Look up finds people by name (names only)', n >= 1, n || ' found');

  -- M. Staff management
  begin
    perform public.staff_add('newbie@beyond-diy.example', 'admin');
    res := res || pg_temp.r('M1 Only a super admin adds staff', false, 'added');
  exception when others then res := res || pg_temp.r('M1 Only a super admin adds staff', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login_mfa(boss);
  begin
    perform public.staff_add('aoife.owner@example.com', 'admin');
    res := res || pg_temp.r('M2 A landlord''s own account can''t be made staff', false, 'added');
  exception when others then res := res || pg_temp.r('M2 A landlord''s own account can''t be made staff', sqlerrm like 'Use a separate account for staff%', 'blocked: ' || sqlerrm);
  end;
  perform public.staff_add('NEWBIE@beyond-diy.example', 'admin');
  perform pg_temp.admin(); perform pg_temp.login_mfa(newbie);
  select role into t from public.staff_me();
  res := res || pg_temp.r('M3 A new admin can sign in to the dashboard', t = 'admin', coalesce(t, 'none'));
  perform pg_temp.admin(); perform pg_temp.login_mfa(boss);
  begin
    perform public.staff_remove(boss);
    res := res || pg_temp.r('M4 A super admin can''t remove themselves', false, 'removed');
  exception when others then res := res || pg_temp.r('M4 A super admin can''t remove themselves', sqlerrm like 'You can''t remove yourself%', 'blocked: ' || sqlerrm);
  end;
  perform public.staff_remove(newbie);
  perform pg_temp.admin(); perform pg_temp.login_mfa(newbie);
  begin
    perform * from public.staff_overview();
    res := res || pg_temp.r('M5 A removed staff member loses access straight away', false, 'opened');
  exception when others then res := res || pg_temp.r('M5 A removed staff member loses access straight away', sqlstate = '42501', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login_mfa(boss);
  select count(*) into n from public.staff_audit_log('account_suspensions', 50, 0);
  res := res || pg_temp.r('M6 Pauses and suspensions are in the audit log', n >= 3, n || ' entries');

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
