-- =============================================================================
-- Beyond DIY - TESTS for Part 6 (dispatch: job offers, who's coming)
-- Run after schema-part-6.sql. All changes are undone. Every row should say PASS.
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
  aoife  constant uuid := '00000000-0000-4000-a000-000000000001';
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  erin   constant uuid := '00000000-0000-4000-a000-000000000005';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  orla   constant uuid := '00000000-0000-4000-a000-000000000008';
  shauna constant uuid := '00000000-0000-4000-a000-000000000014';
  biz_declan constant uuid := '50000000-0000-4000-a000-000000000001';
  biz_shauna constant uuid := '50000000-0000-4000-a000-000000000004';
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; x record; v_issue uuid; v_job uuid; v_offer uuid; v_closed uuid; v_code text;
begin
  begin

  -- A. A report is approved and the nearest verified plumber is asked
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'The bathroom tap will not turn off fully.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.admin();
  select job_code into v_code from public.jobs where id = v_job;   -- the tradesperson can't read the job row yet

  perform pg_temp.login(sean);
  select * into x from public.dispatch_status(v_job);
  res := res || pg_temp.r('A1 The reporter sees the nearest verified plumber being asked, as "First L."',
    x.job_status = 'dispatching' and x.asked_name = 'Declan M.' and x.offer_expires_at > now(), coalesce(x.asked_name, 'nobody'));

  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    perform public.dispatch_status(v_job);
    res := res || pg_temp.r('A2 A housemate cannot see dispatch for someone else''s report', false, 'read');
  exception when others then res := res || pg_temp.r('A2 A housemate cannot see dispatch for someone else''s report', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  begin
    perform public.job_address(v_job);
    res := res || pg_temp.r('A3 The tradesperson cannot see the address before accepting', false, 'read');
  exception when others then res := res || pg_temp.r('A3 The tradesperson cannot see the address before accepting', true, 'blocked: ' || sqlerrm);
  end;
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  select count(*) into n from public.my_job_offers() o where o.job_code = v_code and o.area not like '%Demo Avenue%';
  res := res || pg_temp.r('A4 The offer shows the area, not the street', v_offer is not null and n = 1, '');

  perform pg_temp.admin(); perform pg_temp.login(orla);
  begin
    perform public.respond_to_offer(v_offer, true);
    res := res || pg_temp.r('A5 Another tradesperson cannot accept someone else''s offer', false, 'accepted');
  exception when others then res := res || pg_temp.r('A5 Another tradesperson cannot accept someone else''s offer', true, 'blocked: ' || sqlerrm);
  end;

  -- B. Decline, time-out, nobody left, try again
  perform pg_temp.admin(); perform pg_temp.login(declan);
  perform public.respond_to_offer(v_offer, false);
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select * into x from public.dispatch_status(v_job);
  res := res || pg_temp.r('B1 When one declines, the next closest is asked', x.asked_name = 'Shauna M.' and x.asked_so_far = 2, coalesce(x.asked_name, 'nobody') || ', asked ' || x.asked_so_far);

  perform pg_temp.admin();
  update public.dispatch_offers set expires_at = now() - interval '1 second' where job_id = v_job and response is null;
  perform pg_temp.login(sean);
  perform public.dispatch_tick(v_job);
  select status::text into t from public.jobs where id = v_job;
  res := res || pg_temp.r('B2 When the last one times out, the job shows nobody is free', t = 'no_tradesperson', t);

  begin
    perform public.retry_dispatch(v_job);
    res := res || pg_temp.r('B3 A tenant cannot restart dispatch', false, 'retried');
  exception when others then res := res || pg_temp.r('B3 A tenant cannot restart dispatch', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.retry_dispatch(v_job);
  select * into x from public.dispatch_status(v_job);
  res := res || pg_temp.r('B4 The landlord can try again, and everyone is asked once more', x.job_status = 'dispatching' and x.dispatch_round = 2 and x.asked_name = 'Declan M.', 'round ' || x.dispatch_round);
  begin
    perform public.retry_dispatch(v_job);
    res := res || pg_temp.r('B5 Trying again only works when nobody is free', false, 'retried');
  exception when others then res := res || pg_temp.r('B5 Trying again only works when nobody is free', true, 'blocked: ' || sqlerrm);
  end;

  -- C. Accept, who's coming, on my way, arrived
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);
  select a.address_line1 into t from public.job_address(v_job) a;
  res := res || pg_temp.r('C1 After accepting, the tradesperson sees the address', t is not null, t);

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select * into x from public.job_tradesperson(v_job);
  res := res || pg_temp.r('C2 The tenant sees who is coming, with verified badges, rating and jobs done',
    x.attendee_name = 'Declan M.' and x.id_checked and 'gas_safe' = any(x.badges) and x.jobs_done >= 1 and x.rating is not null,
    x.attendee_name || ', ' || coalesce(x.rating::text, '-') || ' stars, ' || x.jobs_done || ' jobs');

  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    perform public.job_tradesperson(v_job);
    res := res || pg_temp.r('C3 A housemate cannot see who is coming to someone else''s job', false, 'read');
  exception when others then res := res || pg_temp.r('C3 A housemate cannot see who is coming to someone else''s job', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.update_job_progress(v_job, 'arrived');
    res := res || pg_temp.r('C4 The tenant cannot mark the tradesperson as arrived', false, 'updated');
  exception when others then res := res || pg_temp.r('C4 The tenant cannot mark the tradesperson as arrived', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(orla);
  begin
    perform public.update_job_progress(v_job, 'on_way', 5);
    res := res || pg_temp.r('C5 Another tradesperson cannot update this job', false, 'updated');
  exception when others then res := res || pg_temp.r('C5 Another tradesperson cannot update this job', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  begin
    perform public.update_job_progress(v_job, 'on_way', 0);
    res := res || pg_temp.r('C6 An arrival time of 0 minutes is refused', false, 'updated');
  exception when others then res := res || pg_temp.r('C6 An arrival time of 0 minutes is refused', true, 'blocked: ' || sqlerrm);
  end;
  perform public.update_job_progress(v_job, 'on_way', 12);
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select * into x from public.job_tradesperson(v_job);
  res := res || pg_temp.r('C7 "On my way" with a new arrival time shows to the tenant', x.on_way_at is not null and x.eta_minutes = 12, x.eta_minutes::text);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  perform public.update_job_progress(v_job, 'arrived');
  begin
    perform public.update_job_progress(v_job, 'on_way', 10);
    res := res || pg_temp.r('C8 After arriving, "on my way" cannot be sent again', false, 'updated');
  exception when others then res := res || pg_temp.r('C8 After arriving, "on my way" cannot be sent again', true, 'blocked: ' || sqlerrm);
  end;

  -- D. Finished jobs hide the address
  perform pg_temp.admin();
  select j.id into v_closed from public.jobs j where j.assigned_business_id = biz_declan and j.status = 'closed' limit 1;
  perform pg_temp.login(declan);
  begin
    perform public.job_address(v_closed);
    res := res || pg_temp.r('D1 After a job is finished, the address is no longer shown', false, 'read');
  exception when others then res := res || pg_temp.r('D1 After a job is finished, the address is no longer shown', true, 'blocked: ' || sqlerrm);
  end;

  -- E. Availability
  perform pg_temp.admin();
  update public.trade_businesses set is_available = false where id = biz_shauna;
  update public.account_verifications set status = 'pending' where profile_id = shauna;
  perform pg_temp.login(shauna);
  begin
    update public.trade_businesses set is_available = true where id = biz_shauna;
    res := res || pg_temp.r('E1 An unverified tradesperson cannot switch to available', false, 'updated');
  exception when others then res := res || pg_temp.r('E1 An unverified tradesperson cannot switch to available', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(orla);
  update public.trade_businesses set is_available = false where id = biz_declan;
  get diagnostics n = row_count;
  res := res || pg_temp.r('E2 A tradesperson cannot change someone else''s availability', n = 0, n || ' rows');

  begin
    update public.trade_businesses set verification_status = 'verified' where id = biz_declan;
    res := res || pg_temp.r('E3 A tradesperson cannot mark a business verified', false, 'updated');
  exception when others then res := res || pg_temp.r('E3 A tradesperson cannot mark a business verified', true, 'blocked: ' || sqlerrm);
  end;

  -- F. The sweep moves dispatch on when nobody has the app open
  perform pg_temp.admin();
  update public.account_verifications set status = 'verified' where profile_id = shauna;
  update public.trade_businesses set is_available = true where id = biz_shauna;
  perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'The shower is dripping all the time.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.admin();
  update public.dispatch_offers set expires_at = now() - interval '1 second' where job_id = v_job and response is null;
  n := private.sweep_dispatch();
  select b.trading_name into t from public.dispatch_offers o join public.trade_businesses b on b.id = o.business_id
  where o.job_id = v_job and o.response is null;
  res := res || pg_temp.r('F1 The sweep expires a timed-out offer and asks the next person', n >= 1 and t = 'McKee Plumbing', coalesce(t, 'nobody'));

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
