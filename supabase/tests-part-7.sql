-- =============================================================================
-- Beyond DIY - TESTS for Part 7 (quotes, placeholder payments, payouts)
-- Run after schema-part-7.sql. All changes are undone. Every row should say PASS.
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
  niamh  constant uuid := '00000000-0000-4000-a000-000000000003';
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  erin   constant uuid := '00000000-0000-4000-a000-000000000005';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  orla   constant uuid := '00000000-0000-4000-a000-000000000008';
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; x record; q record; v_issue uuid; v_job uuid; v_job2 uuid; v_offer uuid; v_code text; v_quote uuid; v_parts uuid;
begin
  begin
  perform pg_temp.admin(); update public.app_settings set int_value = 0 where key = 'video_triage_required';  -- Part 8.1: these tests cover quotes directly; video triage has its own tests

  -- Set up: Sean reports, Aoife approves, Declan accepts.
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Pipe under the kitchen sink is leaking.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.admin(); select job_code into v_code from public.jobs where id = v_job;
  perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);

  -- A. Sending a service fee quote
  perform pg_temp.admin(); perform pg_temp.login(orla);
  begin
    perform public.send_quote(v_job, 'service_fee', '[{"description":"Call-out","quantity":1,"unit_price_pence":8000}]', 'today');
    res := res || pg_temp.r('A1 Another tradesperson cannot quote on this job', false, 'sent');
  exception when others then res := res || pg_temp.r('A1 Another tradesperson cannot quote on this job', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  begin
    perform public.send_quote(v_job, 'service_fee', '[{"description":"Call-out","quantity":1,"unit_price_pence":8000}]', null);
    res := res || pg_temp.r('A2 A service fee quote must say when they can attend', false, 'sent');
  exception when others then res := res || pg_temp.r('A2 A service fee quote must say when they can attend', true, 'blocked: ' || sqlerrm);
  end;

  v_quote := public.send_quote(v_job, 'service_fee', '[{"description":"Inspection and diagnosis","quantity":1,"unit_price_pence":8000}]', 'today', 'Can come 4 to 6 pm.');
  select * into q from public.quotes where id = v_quote;
  res := res || pg_temp.r('A3 The quote adds commission on top and keeps the attend time and note',
    q.subtotal_pence = 8000 and q.total_pence = 8000 + q.commission_pence and q.commission_pence = (8000 * q.commission_bps + 5000) / 10000
      and q.attend_window = 'today' and q.note = 'Can come 4 to 6 pm.',
    q.total_pence || 'p at ' || q.commission_bps || ' bps');

  perform public.withdraw_quote(v_quote);
  select status::text into t from public.jobs where id = v_job;
  res := res || pg_temp.r('A4 The tradesperson can take back an undecided quote', t = 'accepted', t);
  v_quote := public.send_quote(v_job, 'service_fee', '[{"description":"Inspection and diagnosis","quantity":1,"unit_price_pence":8000}]', 'today');

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.quotes where job_id = v_job;
  res := res || pg_temp.r('A5 Tenants never see prices', n = 0, n::text);

  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select count(*) into n from public.quotes where job_id = v_job and status = 'submitted';
  begin
    perform public.decide_quote(v_quote, true, true);
    res := res || pg_temp.r('A6 A manager can see the quote but cannot approve it', false, 'approved');
  exception when others then res := res || pg_temp.r('A6 A manager can see the quote but cannot approve it', n = 1, 'saw ' || n || ', blocked: ' || sqlerrm);
  end;

  -- B. Accept and pay (placeholder)
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.decide_quote(v_quote, true, false);
    res := res || pg_temp.r('B1 The landlord must accept the dispute rule before paying', false, 'accepted');
  exception when others then res := res || pg_temp.r('B1 The landlord must accept the dispute rule before paying', true, 'blocked: ' || sqlerrm);
  end;
  perform public.decide_quote(v_quote, true, true);
  select pay.status::text || ' ' || pay.amount_pence into t from public.payments pay where pay.quote_id = v_quote;
  res := res || pg_temp.r('B2 Accepting holds the full total (placeholder payment)', t = 'held ' || q.total_pence, t);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  begin
    perform public.withdraw_quote(v_quote);
    res := res || pg_temp.r('B3 A paid quote cannot be taken back', false, 'withdrawn');
  exception when others then res := res || pg_temp.r('B3 A paid quote cannot be taken back', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select count(*) into n from public.payments where job_id = v_job;
  res := res || pg_temp.r('B4 Managers cannot see payments', n = 0, n::text);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  select p.status::text || ' ' || p.amount_pence into t from public.my_payouts() p where p.job_id = v_job;
  res := res || pg_temp.r('B5 The tradesperson sees their full price held (not the landlord total)', t = 'held 8000', t);

  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.dispute_preview(v_job);
    res := res || pg_temp.r('B6 A tenant cannot see the money split', false, 'read');
  exception when others then res := res || pg_temp.r('B6 A tenant cannot see the money split', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select * into x from public.dispute_preview(v_job);
  res := res || pg_temp.r('B7 The preview keeps 35% of the fee and refunds the rest, including commission',
    x.kept_pence = 2800 and x.platform_pence = (2800 * x.commission_bps + 5000) / 10000
      and x.tradesperson_pence = 2800 - x.platform_pence and x.refunded_pence = q.total_pence - 2800,
    'kept ' || x.kept_pence || ', refund ' || x.refunded_pence);

  -- C. Parts
  perform pg_temp.admin(); perform pg_temp.login(declan);
  v_parts := public.send_quote(v_job, 'parts', '[{"description":"Pressure relief valve","quantity":1,"unit_price_pence":1850},{"description":"Fittings and PTFE","quantity":1,"unit_price_pence":620}]');
  select subtotal_pence into n from public.quotes where id = v_parts;
  res := res || pg_temp.r('C1 A parts quote adds up its lines', n = 2470, n::text);

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_parts, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select p.status::text || ' ' || p.amount_pence into t from public.my_payouts() p where p.job_id = v_job and p.kind = 'parts';
  res := res || pg_temp.r('C2 Accepted parts wait for the supplier invoice before paying out', t = 'awaiting_invoice 2470', t);

  begin
    perform public.settle_dispute(v_job, 'We could not agree on the work.');
    res := res || pg_temp.r('C3 The standard rule no longer applies once parts are agreed', false, 'settled');
  exception when others then res := res || pg_temp.r('C3 The standard rule no longer applies once parts are agreed', true, 'blocked: ' || sqlerrm);
  end;

  -- D. "We couldn't agree" on a second job
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Toilet cistern keeps running.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job2 := public.decide_issue(v_issue, true);
  perform pg_temp.admin(); select job_code into v_code from public.jobs where id = v_job2;
  perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);
  v_quote := public.send_quote(v_job2, 'service_fee', '[{"description":"Inspection","quantity":1,"unit_price_pence":8000}]', 'tomorrow');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);
  select * into x from public.dispute_preview(v_job2);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  perform public.settle_dispute(v_job2, 'Customer wants a different approach.');
  perform pg_temp.admin();
  select * into q from public.payments where quote_id = v_quote;
  res := res || pg_temp.r('D1 Settling uses exactly the amounts shown in the preview',
    q.status = 'partly_refunded' and q.tradesperson_share_pence = x.tradesperson_pence and q.platform_share_pence = x.platform_pence
      and q.refunded_pence = x.refunded_pence,
    q.status || ': trade ' || q.tradesperson_share_pence || ', refund ' || q.refunded_pence);

  perform pg_temp.login(declan);
  select p.amount_pence into n from public.my_payouts() p where p.job_id = v_job2;
  res := res || pg_temp.r('D2 Payouts show the tradesperson''s share after the rule', n = x.tradesperson_pence, n::text);

  perform pg_temp.admin(); perform pg_temp.login(erin);
  select count(*) into n from public.my_payouts();
  res := res || pg_temp.r('E1 Someone who is not a tradesperson sees no payouts', n = 0, n::text);
  perform pg_temp.admin(); perform pg_temp.login(orla);
  select count(*) into n from public.my_payouts() p where p.job_id in (v_job, v_job2);
  res := res || pg_temp.r('E2 Another tradesperson cannot see these payouts', n = 0, n::text);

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
