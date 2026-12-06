-- =============================================================================
-- Beyond DIY - TESTS for Part 0.2 (reporting, dispatch, money, evidence, reviews)
-- Run after schema-part-0.2.sql and seed-part-0.2.sql.
-- All changes are undone at the end. Every row should say PASS.
-- =============================================================================

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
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
  erin    constant uuid := '00000000-0000-4000-a000-000000000005';
  declan  constant uuid := '00000000-0000-4000-a000-000000000007';
  orla    constant uuid := '00000000-0000-4000-a000-000000000008';
  ruairi  constant uuid := '00000000-0000-4000-a000-000000000009';
  shauna  constant uuid := '00000000-0000-4000-a000-000000000014';
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  p2 constant uuid := '10000000-0000-4000-a000-000000000002';
  p3 constant uuid := '10000000-0000-4000-a000-000000000003';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  moore constant uuid := '50000000-0000-4000-a000-000000000001';
  lagan constant uuid := '50000000-0000-4000-a000-000000000002';
  doyle constant uuid := '50000000-0000-4000-a000-000000000003';
  mckee constant uuid := '50000000-0000-4000-a000-000000000004';

  res text[] := '{}';
  n int; i int; b boolean; t text; x record;
  v_issue uuid; v_job uuid; v_offer uuid; v_quote uuid; v_parts uuid; v_review uuid; v_dispute uuid;
  v_status public.issue_status;
  v_uuid_dummy uuid;
begin
  begin  -- everything in here is undone at the end
  perform pg_temp.admin(); update public.app_settings set int_value = 0 where key = 'video_triage_required';  -- Part 8.1: these tests cover quotes directly; video triage has its own tests
  -- Part 11 moved plans to one default commission; these tests check a 7% plan rate, so give Aoife's plan 7% here.
  update public.subscriptions s set commission_bps_snapshot = 700
  where s.status in ('trialing', 'active') and s.organisation_id in (select o.id from public.organisations o where o.created_by = '00000000-0000-4000-a000-000000000001');

  ---------------------------------------------------------------- M. Money maths
  perform pg_temp.admin();
  res := res || pg_temp.r('M1 8% of £80.00 is £6.40', private.pct_round(8000, 800) = 640, private.pct_round(8000, 800)::text);
  res := res || pg_temp.r('M2 8% of £24.70 is £1.98 (197.6p rounds up)', private.pct_round(2470, 800) = 198, private.pct_round(2470, 800)::text);
  res := res || pg_temp.r('M3 Half a penny rounds up', private.pct_round(1, 5000) = 1, private.pct_round(1, 5000)::text);
  res := res || pg_temp.r('M4 Under half a penny rounds down', private.pct_round(3, 1500) = 0, private.pct_round(3, 1500)::text);

  ---------------------------------------------------------------- R. Reporting and approval
  perform pg_temp.login(sean);
  select r.issue_id, r.status, r.job_id into v_issue, v_status, v_job
  from public.report_issue(p1, room1, 'plumbing', 'Bathroom sink drains very slowly.', false) r;
  res := res || pg_temp.r('R1 Tenant report waits for landlord approval', v_status = 'awaiting_approval' and v_job is null, v_status::text);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    perform public.decide_issue(v_issue, true);
    res := res || pg_temp.r('R2 Tenant cannot approve their own report', false, 'approved');
  exception when others then res := res || pg_temp.r('R2 Tenant cannot approve their own report', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(erin);
  select count(*) into n from public.issues where id = v_issue;
  res := res || pg_temp.r('R3 Housemate cannot see another tenant''s report', n = 0, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(ciaran);
    perform public.decide_issue(v_issue, true);
    res := res || pg_temp.r('R4 Another landlord cannot approve', false, 'approved');
  exception when others then res := res || pg_temp.r('R4 Another landlord cannot approve', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(ciaran);
    perform public.report_issue(p1, null, 'plumbing', 'Fake report on someone else''s house.');
    res := res || pg_temp.r('R5 Strangers cannot report problems at a property', false, 'reported');
  exception when others then res := res || pg_temp.r('R5 Strangers cannot report problems at a property', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  select o.business_id, extract(epoch from o.expires_at - o.offered_at)::int as secs into x
  from public.dispatch_offers o where o.job_id = v_job and o.response is null;
  res := res || pg_temp.r('D1 Approved job alerts the closest eligible plumber only', x.business_id = moore, 'offered to ' || x.business_id);
  res := res || pg_temp.r('D2 The alert lasts 15 seconds (from settings)', x.secs = 15, x.secs || ' seconds');

  ---------------------------------------------------------------- D. Dispatch and the hidden address
  perform pg_temp.admin(); perform pg_temp.login(orla);
  select count(*) into n from public.my_job_offers();
  res := res || pg_temp.r('D3 An electrician is not alerted for a plumbing job', n = 0, n || ' offers');

  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id, o.area into v_offer, t from public.my_job_offers() o;
  select count(*) into n from public.properties;
  res := res || pg_temp.r('D4 Before accepting, the tradesperson sees only the area, not the address',
                          t = 'BT7, Belfast' and n = 0, 'area "' || t || '", ' || n || ' properties visible');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    perform public.job_address(v_job);
    res := res || pg_temp.r('D5 Address is refused before accepting', false, 'address shown');
  exception when others then res := res || pg_temp.r('D5 Address is refused before accepting', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(shauna);
    perform public.respond_to_offer(v_offer, true);
    res := res || pg_temp.r('D6 Nobody can accept an offer sent to someone else', false, 'accepted');
  exception when others then res := res || pg_temp.r('D6 Nobody can accept an offer sent to someone else', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  perform public.respond_to_offer(v_offer, true);
  select a.address_line1 into t from public.job_address(v_job) a;
  res := res || pg_temp.r('D7 After accepting, the address is shown', t = '14 Demo Avenue', t);

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select a.attendee_name || ' / ' || a.job_code into t from public.job_attendee(v_job) a;
  res := res || pg_temp.r('D8 Tenant sees exactly who is coming and the job code', t like 'Declan Moore / BD-%', t);

  perform pg_temp.admin(); perform pg_temp.login(orla);
  select count(*) into n from public.jobs where id = v_job;
  res := res || pg_temp.r('D9 Other tradespeople cannot see the job', n = 0, n || ' rows');

  ---------------------------------------------------------------- Q. Quotes and payments (Aoife is on a 7% plan)
  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    perform public.submit_quote(v_job, 'parts', '[{"description":"Trap","quantity":1,"unit_price_pence":900}]');
    res := res || pg_temp.r('Q1 Parts cannot be quoted before the service fee is paid', false, 'quoted');
  exception when others then res := res || pg_temp.r('Q1 Parts cannot be quoted before the service fee is paid', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  v_quote := public.submit_quote(v_job, 'service_fee', '[{"description":"Call-out","quantity":1,"unit_price_pence":8000}]');
  select q.commission_pence, q.total_pence into x from public.quotes q where q.id = v_quote;
  res := res || pg_temp.r('Q2 Commission uses the landlord''s plan rate (7%: £80.00 + £5.60 = £85.60)',
                          x.commission_pence = 560 and x.total_pence = 8560, x.commission_pence || ' / ' || x.total_pence);

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.quotes;
  res := res || pg_temp.r('Q3 Tenants never see prices', n = 0, n || ' rows');

  perform pg_temp.admin();
  begin
    perform pg_temp.login(niamh);
    perform public.decide_quote(v_quote, true, true);
    res := res || pg_temp.r('Q4 A manager cannot approve prices', false, 'approved');
  exception when others then res := res || pg_temp.r('Q4 A manager cannot approve prices', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.decide_quote(v_quote, true, false);
    res := res || pg_temp.r('Q5 The dispute rule must be accepted before paying', false, 'accepted');
  exception when others then res := res || pg_temp.r('Q5 The dispute rule must be accepted before paying', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);
  select p.status, p.amount_pence into x from public.payments p where p.quote_id = v_quote;
  res := res || pg_temp.r('Q6 Accepted service fee is HELD by the provider', x.status = 'held' and x.amount_pence = 8560, x.status || ' ' || x.amount_pence);

  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select count(*) into n from public.payments;
  res := res || pg_temp.r('Q7 Managers cannot see payments', n = 0, n || ' rows');

  perform pg_temp.admin(); perform pg_temp.login(declan);
  v_parts := public.submit_quote(v_job, 'parts',
    '[{"description":"Basin trap kit","quantity":1,"unit_price_pence":1470},{"description":"Washers","quantity":2,"unit_price_pence":500}]');
  select q.subtotal_pence, q.commission_pence, q.total_pence into x from public.quotes q where q.id = v_parts;
  res := res || pg_temp.r('Q8 Itemised parts quote adds up (£24.70 + 7% = £26.43)',
                          x.subtotal_pence = 2470 and x.commission_pence = 173 and x.total_pence = 2643,
                          x.subtotal_pence || ' + ' || x.commission_pence || ' = ' || x.total_pence);

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_parts, true);
  select p.status into t from public.payments p where p.quote_id = v_parts;
  res := res || pg_temp.r('Q9 Parts money waits for the supplier invoice', t = 'awaiting_invoice', t);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    perform public.complete_job(v_job);
    res := res || pg_temp.r('Q10 Job cannot close while parts are unpaid (no invoice)', false, 'closed');
  exception when others then res := res || pg_temp.r('Q10 Job cannot close while parts are unpaid (no invoice)', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'supplier_invoice', v_issue || '/evidence/invoice.pdf');
  select p.status, p.tradesperson_share_pence into x from public.payments p where p.quote_id = v_parts;
  res := res || pg_temp.r('Q11 Invoice uploaded: tradesperson gets the full £24.70 for parts',
                          x.status = 'paid_out' and x.tradesperson_share_pence = 2470, x.status || ' ' || x.tradesperson_share_pence);

  ---------------------------------------------------------------- E. Evidence and closing
  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    perform public.complete_job(v_job);
    res := res || pg_temp.r('E1 Job cannot close without before and after photos', false, 'closed');
  exception when others then res := res || pg_temp.r('E1 Job cannot close without before and after photos', sqlerrm like '%before photo%', sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(sean);
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'after_photo', 'fake.jpg');
    res := res || pg_temp.r('E2 Only people on the job can add evidence', false, 'inserted');
  exception when others then res := res || pg_temp.r('E2 Only people on the job can add evidence', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into public.job_evidence (job_id, kind, file_path) values
    (v_job, 'before_photo', v_issue || '/evidence/b.jpg'), (v_job, 'after_photo', v_issue || '/evidence/a.jpg');
  perform public.complete_job(v_job);
  select p.status, p.tradesperson_share_pence, p.platform_share_pence into x
  from public.payments p where p.quote_id = v_quote;
  res := res || pg_temp.r('E3 Closing releases the service fee: £80.00 to tradesperson, £5.60 commission',
                          x.status = 'released' and x.tradesperson_share_pence = 8000 and x.platform_share_pence = 560,
                          x.status || ' ' || x.tradesperson_share_pence || '/' || x.platform_share_pence);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'after_photo', 'late.jpg');
    res := res || pg_temp.r('E4 No evidence can be added after closing', false, 'inserted');
  exception when others then res := res || pg_temp.r('E4 No evidence can be added after closing', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(aoife);
    perform public.settle_dispute(v_job, 'Changed my mind after the work.');
    res := res || pg_temp.r('E5 The dispute rule cannot be used after the work is done', false, 'settled');
  exception when others then res := res || pg_temp.r('E5 The dispute rule cannot be used after the work is done', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- V. Reviews
  perform pg_temp.admin();
  begin
    perform pg_temp.login(erin);
    perform public.leave_review(v_job, 'tradesperson', 1, 'Never met him.');
    res := res || pg_temp.r('V1 People not on the job cannot review it', false, 'reviewed');
  exception when others then res := res || pg_temp.r('V1 People not on the job cannot review it', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(sean);
  perform public.leave_review(v_job, 'tradesperson', 5, 'Quick and tidy.');
  begin
    perform public.leave_review(v_job, 'tradesperson', 1, 'Second go.');
    res := res || pg_temp.r('V2 One review per person per job', false, 'second review accepted');
  exception when others then res := res || pg_temp.r('V2 One review per person per job', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  v_review := public.leave_review(v_job, 'tenant', 4, 'Friendly, but the bathroom was hard to access.');
  perform pg_temp.admin(); perform pg_temp.login(orla);
  select count(*) into n from public.reviews where id = v_review;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select count(*) into i from public.reviews where id = v_review;
  res := res || pg_temp.r('V3 Reviews of tenants: verified tradespeople can see them, landlords cannot',
                          n = 1 and i = 0, 'trade ' || n || ', landlord ' || i);
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.reviews where id = v_review;
  res := res || pg_temp.r('V4 Tenants can see reviews about themselves', n = 1, n || ' rows');

  perform public.reply_to_review(v_review, 'Thanks - I''ve cleared the access to the bathroom now.');
  begin
    perform public.reply_to_review(v_review, 'Another reply.');
    res := res || pg_temp.r('V5 One reply per review', false, 'second reply accepted');
  exception when others then res := res || pg_temp.r('V5 One reply per review', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(erin);
    perform public.reply_to_review(v_review, 'Not my review.');
    res := res || pg_temp.r('V6 Only the person reviewed can reply', false, 'replied');
  exception when others then res := res || pg_temp.r('V6 Only the person reviewed can reply', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  select j.id into v_uuid_dummy from public.jobs j where j.status = 'service_fee_quoted' limit 1;
  begin
    perform pg_temp.login(aoife);
    perform public.leave_review(v_uuid_dummy, 'tradesperson', 5, 'Too early.');
    res := res || pg_temp.r('V7 No reviews before the job is completed and paid', false, 'reviewed');
  exception when others then res := res || pg_temp.r('V7 No reviews before the job is completed and paid', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login_anon();
    select count(*) into n from public.reviews;
    res := res || pg_temp.r('V8 Visitors who are not signed in cannot read reviews', n = 0, n || ' rows');
  exception when others then res := res || pg_temp.r('V8 Visitors who are not signed in cannot read reviews', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    update public.reviews set status = 'hidden' where id = v_review;
    res := res || pg_temp.r('V9 Hiding a review always needs a written reason', false, 'hidden without reason');
  exception when others then res := res || pg_temp.r('V9 Hiding a review always needs a written reason', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- S. Dispute rule at 8% (Ciaran is on Starter)
  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  select r.job_id into v_job from public.report_issue(p3, null, 'plumbing', 'Outside tap is leaking at the wall.') r;
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o;
  perform public.respond_to_offer(v_offer, true);
  v_quote := public.submit_quote(v_job, 'service_fee', '[{"description":"Call-out","quantity":1,"unit_price_pence":8000}]');
  select q.total_pence into n from public.quotes q where q.id = v_quote;
  res := res || pg_temp.r('S1 Your example: £80.00 + 8% = £86.40', n = 8640, n::text);

  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  perform public.decide_quote(v_quote, true, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  v_parts := public.submit_quote(v_job, 'parts', '[{"description":"Outside tap and fittings","quantity":1,"unit_price_pence":2470}]');
  select q.total_pence into n from public.quotes q where q.id = v_parts;
  res := res || pg_temp.r('S2 Your example: parts £24.70 + £1.98 = £26.68', n = 2668, n::text);

  perform pg_temp.admin(); perform pg_temp.login(ciaran);
  v_dispute := public.settle_dispute(v_job, 'Could not agree on the parts price.');
  select d.service_paid_pence, d.kept_pence, d.tradesperson_share_pence, d.platform_share_pence, d.refunded_pence into x
  from public.disputes d where d.id = v_dispute;
  res := res || pg_temp.r('S3 Your example: paid £86.40, kept £28.00 (£25.76 + £2.24), refunded £58.40',
                          x.service_paid_pence = 8640 and x.kept_pence = 2800 and x.tradesperson_share_pence = 2576
                          and x.platform_share_pence = 224 and x.refunded_pence = 5840,
                          x.service_paid_pence || ' / ' || x.kept_pence || ' (' || x.tradesperson_share_pence || ' + '
                          || x.platform_share_pence || ') / ' || x.refunded_pence);
  select count(*) into n from public.quotes where id = v_parts and status = 'withdrawn';
  res := res || pg_temp.r('S4 The open parts quote is withdrawn after the dispute', n = 1, n || ' withdrawn');

  ---------------------------------------------------------------- C. Dispatch chain and timeouts (Aoife's flat)
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select r.job_id into v_job from public.report_issue(p2, null, 'plumbing', 'Kitchen sink is blocked.') r;
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o;
  perform public.respond_to_offer(v_offer, false);
  perform pg_temp.admin();
  select o.business_id into v_uuid_dummy from public.dispatch_offers o where o.job_id = v_job and o.response is null;
  res := res || pg_temp.r('C1 When one declines, the next closest is alerted', v_uuid_dummy = mckee, 'now offered to ' || v_uuid_dummy);

  update public.dispatch_offers set expires_at = now() - interval '1 second' where job_id = v_job and response is null;
  begin
    perform pg_temp.login(shauna);
    perform pg_temp.admin();
    select o.id into v_offer from public.dispatch_offers o where o.job_id = v_job and o.response is null;
    perform pg_temp.login(shauna);
    perform public.respond_to_offer(v_offer, true);
    res := res || pg_temp.r('C2 An offer cannot be accepted after its 15 seconds', false, 'accepted');
  exception when others then res := res || pg_temp.r('C2 An offer cannot be accepted after its 15 seconds', sqlerrm like '%expired%', sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.dispatch_tick(v_job);
  select j.status into t from public.jobs j where j.id = v_job;
  res := res || pg_temp.r('C3 When nobody eligible is left, the job is marked "no tradesperson"', t = 'no_tradesperson', t);

  perform pg_temp.admin();
  begin
    perform pg_temp.login(erin);
    perform public.dispatch_tick(v_job);
    res := res || pg_temp.r('C4 Unrelated users cannot push dispatch', false, 'ran');
  exception when others then res := res || pg_temp.r('C4 Unrelated users cannot push dispatch', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- G. Emergencies and gas jobs
  perform pg_temp.admin(); perform pg_temp.login(erin);
  select r.issue_id, r.job_id, r.status, r.is_emergency, r.emergency_kind into x
  from public.report_issue(p1, null, 'plumbing', 'I can smell gas near the boiler cupboard!', false) r;
  res := res || pg_temp.r('G1 "Smell gas" is an emergency even if the app did not flag it',
                          x.is_emergency and x.emergency_kind = 'gas', coalesce(x.emergency_kind, 'none'));
  res := res || pg_temp.r('G2 Emergencies skip landlord approval', x.status = 'approved' and x.job_id is not null, x.status::text);
  v_job := x.job_id; v_issue := x.issue_id;
  perform pg_temp.admin();
  select j.required_trade into t from public.jobs j where j.id = v_job;
  res := res || pg_temp.r('G3 A gas emergency goes to a Gas Safe engineer, not a plumber', t = 'gas', t);

  perform pg_temp.login(erin);
  select r.is_emergency, r.is_urgent, r.status into x
  from public.report_issue(p1, null, 'oil_heating', 'There is a heating oil leak around the tank in the yard.') r;
  res := res || pg_temp.r('G4 Heating oil leak is URGENT (amber), not a 999 emergency',
                          not x.is_emergency and x.is_urgent, 'emergency ' || x.is_emergency || ', urgent ' || x.is_urgent);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o where o.is_emergency;
  perform public.respond_to_offer(v_offer, true);
  v_quote := public.submit_quote(v_job, 'service_fee', '[{"description":"Emergency gas call-out","quantity":1,"unit_price_pence":12000}]');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into public.job_evidence (job_id, kind, file_path) values
    (v_job, 'before_photo', v_issue || '/evidence/b.jpg'), (v_job, 'after_photo', v_issue || '/evidence/a.jpg');
  begin
    perform public.complete_job(v_job);
    res := res || pg_temp.r('G5 Gas job needs part photos, invoice, certificate and Gas Safe ID', false, 'closed');
  exception when others then
    res := res || pg_temp.r('G5 Gas job needs part photos, invoice, certificate and Gas Safe ID',
                            sqlerrm like '%batch number%' and sqlerrm like '%supplier invoice%' and sqlerrm like '%certificate%'
                            and sqlerrm like '%Gas Safe ID%', sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'part_photo', v_issue || '/evidence/p.jpg');
    res := res || pg_temp.r('G6 A part photo must include the batch number', false, 'inserted');
  exception when others then res := res || pg_temp.r('G6 A part photo must include the batch number', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into public.job_evidence (job_id, kind, file_path, batch_number) values
    (v_job, 'part_photo', v_issue || '/evidence/p.jpg', 'BATCH-2026-114'),
    (v_job, 'supplier_invoice', v_issue || '/evidence/i.pdf', null),
    (v_job, 'certificate', v_issue || '/evidence/c.pdf', null);
  perform public.complete_job(v_job, '5551234');
  select j.status into t from public.jobs j where j.id = v_job;
  res := res || pg_temp.r('G7 With all evidence, the gas job closes', t = 'closed', t);

  ---------------------------------------------------------------- L. Who may attend
  perform pg_temp.admin();
  res := res || pg_temp.r('L1 A handyman is never eligible for gas work',
                          not private.business_eligible_for(doyle, 'gas', 'gas'), '');
  res := res || pg_temp.r('L2 A handyman is eligible for carpentry',
                          private.business_eligible_for(doyle, 'carpentry', 'carpentry'), '');

  update public.business_credentials set expires_on = '2020-01-01' where business_id = moore and kind = 'gas_safe';
  res := res || pg_temp.r('L3 An expired Gas Safe registration blocks gas jobs',
                          not private.business_eligible_for(moore, 'gas', 'gas'), '');
  update public.business_credentials set expires_on = '2027-06-30' where business_id = moore and kind = 'gas_safe';

  update public.trade_businesses set verification_status = 'suspended' where id = moore;
  res := res || pg_temp.r('L4 A suspended tradesperson gets no jobs', not private.business_eligible_for(moore, 'plumbing', 'plumbing'), '');
  update public.trade_businesses set verification_status = 'verified' where id = moore;

  perform pg_temp.login(declan);
  update public.business_credentials set reference = '5559999' where business_id = moore and kind = 'gas_safe';
  perform pg_temp.admin();
  select c.status into t from public.business_credentials c where c.business_id = moore and c.kind = 'gas_safe';
  res := res || pg_temp.r('L5 Editing a verified credential sends it back to review', t = 'pending', t);

  begin
    perform pg_temp.login(declan);
    update public.business_credentials set status = 'verified' where business_id = moore and kind = 'gas_safe';
    res := res || pg_temp.r('L6 Tradespeople cannot verify their own credentials', false, 'updated');
  exception when others then res := res || pg_temp.r('L6 Tradespeople cannot verify their own credentials', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select r.job_id into v_job from public.report_issue(p2, null, 'electrical', 'Hall light switch does nothing.') r;
  perform pg_temp.admin(); perform pg_temp.login(orla);
  select o.offer_id into v_offer from public.my_job_offers() o;
  begin
    perform public.respond_to_offer(v_offer, true, ruairi);
    res := res || pg_temp.r('L7 A worker who has not passed verification cannot attend', false, 'accepted');
  exception when others then res := res || pg_temp.r('L7 A worker who has not passed verification cannot attend', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- A. Assistant chat and settings
  perform pg_temp.admin(); perform pg_temp.login(erin);
  select count(*) into n from public.assistant_messages;
  res := res || pg_temp.r('A1 People see only their own assistant chats', n = 0, n || ' of Sean''s messages visible');
  begin
    -- Since Part 12e real AI answers may be labelled 'model'; any other label (e.g. a person) is still refused.
    insert into public.assistant_messages (role, content, responder) values ('assistant', 'Pretend person answer', 'human');
    res := res || pg_temp.r('A2 The app cannot log answers as coming from a person', false, 'inserted');
  exception when others then res := res || pg_temp.r('A2 The app cannot log answers as coming from a person', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin();
  begin
    perform pg_temp.login(declan);
    update public.app_settings set int_value = 3600 where key = 'dispatch_offer_seconds';
    res := res || pg_temp.r('A3 Users cannot change platform settings', false, 'updated');
  exception when others then res := res || pg_temp.r('A3 Users cannot change platform settings', true, 'blocked: ' || sqlerrm);
  end;

  ---------------------------------------------------------------- Z. Configuration checks
  perform pg_temp.admin();
  select count(*) into n from pg_tables where schemaname = 'public' and not rowsecurity;
  res := res || pg_temp.r('Z1 Every table (old and new) has Row Level Security on', n = 0, n || ' without RLS');
  select count(*) into n from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public' and table_name not in ('plans', 'plan_prices', 'billing_discounts');  -- Part 11: upfront discounts are public too
  res := res || pg_temp.r('Z2 Visitors still have no access beyond the price list', n = 0, n || ' grants');
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false);
  res := res || pg_temp.r('Z3 Every privileged function has a locked search_path', n = 0, n || ' unsafe');
  select count(*) into n from storage.buckets where id = 'job-media' and not public;
  res := res || pg_temp.r('Z4 Job photo storage is private', n = 1, '');
  begin
    delete from auth.users where id = declan;   -- one erasure request at a time
    delete from auth.users where id = sean;
    select count(*) into n from public.profiles where id in (declan, sean);
    res := res || pg_temp.r('Z5 Accounts with job history can still be deleted on request (UK GDPR)', n = 0, n || ' profiles left');
  exception when others then res := res || pg_temp.r('Z5 Accounts with job history can still be deleted on request (UK GDPR)', false, sqlerrm);
  end;

  perform pg_temp.admin();
  raise exception using errcode = 'P0001', message = '__undo_test_changes__';
  exception when sqlstate 'P0001' then
    if sqlerrm <> '__undo_test_changes__' then raise; end if;
  end;

  select count(*) into n from public.jobs;
  res := res || pg_temp.r('Z6 Demo data is back exactly as it was', n = 2, n || ' demo jobs');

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
