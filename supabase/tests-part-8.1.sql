-- =============================================================================
-- Beyond DIY - TESTS for Part 8.1 (video triage, video-fix fee, ask again)
-- Run after schema-part-8.1.sql. All changes are undone. Every row should say PASS.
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

-- Helper: the given tradesperson accepts the open offer for a job.
create or replace function pg_temp.accept_job(p_job uuid, p_trade uuid) returns void language plpgsql as $$
declare v_code text; v_offer uuid;
begin
  perform pg_temp.admin();
  select job_code into v_code from public.jobs where id = p_job;
  perform pg_temp.login(p_trade);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);
end $$;
create or replace function pg_temp.room(p_job uuid) returns void language plpgsql as $$
begin
  perform pg_temp.admin();
  perform public.set_video_room(p_job, 'bd-test-' || left(replace(p_job::text, '-', ''), 12), now() + interval '2 hours');
end $$;

do $tests$
declare
  aoife  constant uuid := '00000000-0000-4000-a000-000000000001';
  niamh  constant uuid := '00000000-0000-4000-a000-000000000003';
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  erin   constant uuid := '00000000-0000-4000-a000-000000000005';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; x record; v_issue uuid; v_job uuid; v_quote uuid; v_new uuid; v_fee int;
begin
  begin

  -- A. Video call before any quote
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Kitchen tap is loose and drips.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.accept_job(v_job, declan);

  begin
    perform public.send_quote(v_job, 'service_fee', '[{"description":"Inspection","quantity":1,"unit_price_pence":8000}]', 'today');
    res := res || pg_temp.r('A1 No service fee quote before the video call', false, 'sent');
  exception when others then res := res || pg_temp.r('A1 No service fee quote before the video call', sqlerrm like 'Do the video call first%', 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.record_triage(v_job, 'visit_needed');
    res := res || pg_temp.r('A2 The outcome can''t be recorded before a call is started', false, 'recorded');
  exception when others then res := res || pg_temp.r('A2 The outcome can''t be recorded before a call is started', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select * into x from public.video_call_access(v_job);
  res := res || pg_temp.r('A3 The tenant who reported it can join the call', x.display_name = 'Sean D.' and not x.is_tradesperson, x.display_name);
  begin
    perform public.set_video_room(v_job, 'sneaky-room', now() + interval '1 day');
    res := res || pg_temp.r('A4 Only the server can set the video room', false, 'set');
  exception when others then res := res || pg_temp.r('A4 Only the server can set the video room', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    perform public.video_call_access(v_job);
    res := res || pg_temp.r('A5 A housemate cannot join the call', false, 'joined');
  exception when others then res := res || pg_temp.r('A5 A housemate cannot join the call', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  perform set_config('role', 'service_role', true);
  perform public.set_video_room(v_job, 'bd-service-role-test', now() + interval '2 hours');
  perform pg_temp.admin();
  select video_room_name into t from public.jobs where id = v_job;
  res := res || pg_temp.r('A6a The server (service role) can set the video room', t = 'bd-service-role-test', t);
  perform pg_temp.login(sean);
  begin
    perform public.record_triage(v_job, 'visit_needed');
    res := res || pg_temp.r('A6 The tenant cannot record the call outcome', false, 'recorded');
  exception when others then res := res || pg_temp.r('A6 The tenant cannot record the call outcome', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  perform public.record_triage(v_job, 'visit_needed', 'Needs a new cartridge.');
  v_quote := public.send_quote(v_job, 'service_fee', '[{"description":"Inspection","quantity":1,"unit_price_pence":8000}]', 'today');
  res := res || pg_temp.r('A7 After "Visit needed", the service fee quote can be sent', v_quote is not null, '');

  -- B. Fixed on the call (owner agreed first), confirmed fixed
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Toilet will not stop running.') r2;
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  begin
    perform public.agree_video_fix(v_issue);
    res := res || pg_temp.r('B1 A manager cannot agree the video-fix fee', false, 'agreed');
  exception when others then res := res || pg_temp.r('B1 A manager cannot agree the video-fix fee', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  v_fee := public.agree_video_fix(v_issue);
  perform pg_temp.accept_job(v_job, declan);
  perform pg_temp.room(v_job);
  perform pg_temp.login(declan);
  perform public.record_triage(v_job, 'fixed_on_call', 'Adjusted the float valve.');
  perform pg_temp.admin();
  select j.status::text || ' / ' || pay.status::text || ' / ' || q.subtotal_pence into t
  from public.jobs j join public.quotes q on q.job_id = j.id join public.payments pay on pay.quote_id = q.id where j.id = v_job;
  res := res || pg_temp.r('B2 "Fixed on the call" holds the agreed fee and waits for confirmation', t = 'video_fix_pending / held / ' || v_fee, t);

  perform pg_temp.login(declan);
  begin
    perform public.confirm_video_fix(v_job, true);
    res := res || pg_temp.r('B3 The tradesperson cannot confirm their own fix', false, 'confirmed');
  exception when others then res := res || pg_temp.r('B3 The tradesperson cannot confirm their own fix', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(sean);
  perform public.confirm_video_fix(v_job, true);
  perform pg_temp.admin();
  select j.status::text || ' / ' || pay.status::text into t from public.jobs j join public.payments pay on pay.job_id = j.id where j.id = v_job;
  res := res || pg_temp.r('B4 When the tenant confirms it''s fixed, the job closes and the fee is released', t = 'closed / released', t);
  perform pg_temp.login(declan);
  select p.amount_pence into n from public.my_payouts() p where p.job_id = v_job;
  res := res || pg_temp.r('B5 The tradesperson receives the full fee', n = v_fee, n::text);
  perform pg_temp.admin(); perform pg_temp.login(sean);
  perform public.leave_review(v_job, 'tradesperson', 5, 'Sorted it on the call.');
  res := res || pg_temp.r('B6 A job fixed on the call can be reviewed', true, '');

  -- C. Fixed on the call, but it isn't really fixed
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select r2.issue_id, r2.job_id into v_issue, v_job from public.report_issue(p1, null, 'plumbing', 'Hall radiator valve is weeping.') r2;
  perform public.agree_video_fix(v_issue);
  perform pg_temp.accept_job(v_job, declan);
  perform pg_temp.room(v_job);
  perform pg_temp.login(declan);
  perform public.record_triage(v_job, 'fixed_on_call');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.confirm_video_fix(v_job, false);
  perform pg_temp.admin();
  select j.status::text || ' / ' || j.triage_outcome || ' / ' || pay.status::text into t
  from public.jobs j join public.payments pay on pay.job_id = j.id where j.id = v_job;
  res := res || pg_temp.r('C1 "Not fixed" refunds in full and moves to a visit', t = 'accepted / visit_needed / refunded', t);
  perform pg_temp.login(declan);
  v_quote := public.send_quote(v_job, 'service_fee', '[{"description":"Inspection","quantity":1,"unit_price_pence":8000}]', 'tomorrow');
  res := res || pg_temp.r('C2 The tradesperson can then quote for a visit', v_quote is not null, '');

  -- D. No agreement, no video-fix fee
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Shower head is cracked.') r2;
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.accept_job(v_job, declan);
  perform pg_temp.room(v_job);
  perform pg_temp.login(declan);
  begin
    perform public.record_triage(v_job, 'fixed_on_call');
    res := res || pg_temp.r('D1 Without the owner''s agreement, "fixed on the call" can''t be charged', false, 'charged');
  exception when others then res := res || pg_temp.r('D1 Without the owner''s agreement, "fixed on the call" can''t be charged', true, 'blocked: ' || sqlerrm);
  end;

  -- E. Not my trade: handed back, the next person is asked
  perform public.record_triage(v_job, 'not_my_trade', 'This needs a specialist.');
  perform pg_temp.admin();
  select j.status::text || ' / ' || coalesce(b.trading_name, '-') into t
  from public.jobs j left join public.dispatch_offers o on o.job_id = j.id and o.response is null
  left join public.trade_businesses b on b.id = o.business_id where j.id = v_job;
  res := res || pg_temp.r('E1 "Not my trade" hands the job back and asks the next closest', t = 'dispatching / McKee Plumbing', t);
  perform pg_temp.login(declan);
  select count(*) into n from public.jobs where id = v_job;
  res := res || pg_temp.r('E2 The first tradesperson no longer sees the job', n = 0, n::text);

  -- F. Emergency found on the call
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select r2.issue_id, r2.job_id into v_issue, v_job from public.report_issue(p1, null, 'plumbing', 'Damp patch spreading under the bath.') r2;
  perform pg_temp.accept_job(v_job, declan);
  perform pg_temp.room(v_job);
  perform pg_temp.login(declan);
  perform public.record_triage(v_job, 'emergency', 'Water is near the light fitting below.');
  perform pg_temp.admin();
  select is_emergency into strict x from public.issues where id = v_issue;
  res := res || pg_temp.r('F1 "Emergency" turns the report into an emergency', x.is_emergency, '');

  -- G. "We couldn't agree", then ask again
  perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'The bath panel is loose and cracked.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.accept_job(v_job, declan);
  perform pg_temp.room(v_job);
  perform pg_temp.login(declan);
  perform public.record_triage(v_job, 'visit_needed');
  v_quote := public.send_quote(v_job, 'service_fee', '[{"description":"Inspection","quantity":1,"unit_price_pence":8000}]', 'today');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);
  perform public.settle_dispute(v_job, 'Could not agree on the repair.');

  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    perform public.ask_again(v_issue);
    res := res || pg_temp.r('G1 A housemate cannot ask again for someone else''s report', false, 'asked');
  exception when others then res := res || pg_temp.r('G1 A housemate cannot ask again for someone else''s report', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select status::text into t from public.jobs where issue_id = v_issue;
  res := res || pg_temp.r('G2 The tenant can see the job ended without the work', t = 'settled_by_dispute_rule', t);
  v_new := public.ask_again(v_issue);
  select status::text || ' / ' || (follow_up_of = v_issue)::text into t from public.issues where id = v_new;
  res := res || pg_temp.r('G3 The tenant''s new request waits for the landlord', t = 'awaiting_approval / true', t);
  begin
    perform public.ask_again(v_issue);
    res := res || pg_temp.r('G4 Only one open request again at a time', false, 'asked');
  exception when others then res := res || pg_temp.r('G4 Only one open request again at a time', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_new, true);
  perform pg_temp.admin();
  select b.trading_name into t from public.dispatch_offers o join public.trade_businesses b on b.id = o.business_id
  where o.job_id = v_job and o.response is null;
  res := res || pg_temp.r('G5 The new request skips the tradesperson they couldn''t agree with', t = 'McKee Plumbing', coalesce(t, 'nobody'));

  perform pg_temp.login(aoife);
  select j.issue_id into v_issue from public.jobs j where j.status = 'closed' limit 1;
  begin
    perform public.ask_again(v_issue);
    res := res || pg_temp.r('G6 Ask again only applies after a job ended without the work', false, 'asked');
  exception when others then res := res || pg_temp.r('G6 Ask again only applies after a job ended without the work', true, 'blocked: ' || sqlerrm);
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
