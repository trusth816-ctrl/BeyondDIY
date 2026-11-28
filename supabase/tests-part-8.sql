-- =============================================================================
-- Beyond DIY - TESTS for Part 8 (evidence, closing the job, reviews)
-- Run after schema-part-8.sql. All changes are undone. Every row should say PASS.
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
  n int; t text; x record; v_issue uuid; v_job uuid; v_offer uuid; v_code text; v_quote uuid; v_review uuid; v_gas_issue uuid; v_gas uuid;
begin
  begin
  perform pg_temp.admin(); update public.app_settings set int_value = 0 where key = 'video_triage_required';  -- Part 8.1: these tests cover quotes directly; video triage has its own tests

  -- Set up: a job with the service fee paid.
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'plumbing', 'Bath tap is dripping all night.') r2;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.admin(); select job_code into v_code from public.jobs where id = v_job;
  perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);
  v_quote := public.send_quote(v_job, 'service_fee', '[{"description":"Inspection","quantity":1,"unit_price_pence":8000}]', 'today');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);

  -- A. Evidence
  perform pg_temp.admin(); perform pg_temp.login(declan);
  begin
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'before_photo', v_issue || '/before.jpg');
    res := res || pg_temp.r('A1 Evidence outside the job''s evidence folder is refused', false, 'inserted');
  exception when others then res := res || pg_temp.r('A1 Evidence outside the job''s evidence folder is refused', true, 'blocked: ' || sqlerrm);
  end;
  begin
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'before_photo', v_issue || '/evidence/../x.jpg');
    res := res || pg_temp.r('A2 A path with ".." is refused', false, 'inserted');
  exception when others then res := res || pg_temp.r('A2 A path with ".." is refused', true, 'blocked: ' || sqlerrm);
  end;
  insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'before_photo', v_issue || '/evidence/before-1.jpg');
  res := res || pg_temp.r('A3 The tradesperson on the job can add evidence in the right folder', true, '');

  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'after_photo', v_issue || '/evidence/fake.jpg');
    res := res || pg_temp.r('A4 A tenant cannot add evidence', false, 'inserted');
  exception when others then res := res || pg_temp.r('A4 A tenant cannot add evidence', true, 'blocked: ' || sqlerrm);
  end;

  -- Storage rules
  insert into storage.objects (bucket_id, name) values ('job-media', v_issue || '/photo-9.jpg');
  res := res || pg_temp.r('A5 The reporter can upload a report photo to storage', true, '');
  begin
    insert into storage.objects (bucket_id, name) values ('job-media', v_issue || '/evidence/fake.jpg');
    res := res || pg_temp.r('A6 The reporter cannot upload into the evidence folder', false, 'uploaded');
  exception when others then res := res || pg_temp.r('A6 The reporter cannot upload into the evidence folder', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into storage.objects (bucket_id, name) values ('job-media', v_issue || '/evidence/after-1.jpg');
  res := res || pg_temp.r('A7 The tradesperson on the job can upload evidence to storage', true, '');
  perform pg_temp.admin(); perform pg_temp.login(orla);
  begin
    insert into storage.objects (bucket_id, name) values ('job-media', v_issue || '/evidence/x.jpg');
    res := res || pg_temp.r('A8 Another tradesperson cannot upload evidence', false, 'uploaded');
  exception when others then res := res || pg_temp.r('A8 Another tradesperson cannot upload evidence', true, 'blocked: ' || sqlerrm);
  end;

  -- B. Closing the job
  perform pg_temp.admin(); perform pg_temp.login(declan);
  begin
    perform public.complete_job(v_job);
    res := res || pg_temp.r('B1 A job cannot close without an after photo', false, 'closed');
  exception when others then res := res || pg_temp.r('B1 A job cannot close without an after photo', sqlerrm like '%after photo%', 'blocked: ' || sqlerrm);
  end;
  insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'after_photo', v_issue || '/evidence/after-1.jpg');
  perform public.complete_job(v_job);
  perform pg_temp.admin();
  select j.status::text || ' / ' || pay.status::text into t from public.jobs j join public.payments pay on pay.job_id = j.id where j.id = v_job;
  res := res || pg_temp.r('B2 Closing with evidence finishes the job and releases the fee', t = 'closed / released', t);

  perform pg_temp.login(declan);
  begin
    insert into public.job_evidence (job_id, kind, file_path) values (v_job, 'other', v_issue || '/evidence/late.jpg');
    res := res || pg_temp.r('B3 No evidence can be added after closing', false, 'inserted');
  exception when others then res := res || pg_temp.r('B3 No evidence can be added after closing', true, 'blocked: ' || sqlerrm);
  end;

  -- C. Reviews
  perform pg_temp.admin(); perform pg_temp.login(sean);
  v_review := public.leave_review(v_job, 'tradesperson', 5, 'On time and tidy.');
  begin
    perform public.leave_review(v_job, 'tradesperson', 1, 'Changed my mind');
    res := res || pg_temp.r('C1 One review per person per job', false, 'second review');
  exception when others then res := res || pg_temp.r('C1 One review per person per job', true, 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    perform public.leave_review(v_job, 'tradesperson', 1, 'Never met him');
    res := res || pg_temp.r('C2 Someone not involved cannot review', false, 'reviewed');
  exception when others then res := res || pg_temp.r('C2 Someone not involved cannot review', true, 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.tradesperson_reviews(v_job);
    res := res || pg_temp.r('C3 A housemate cannot list reviews through this job', false, 'read');
  exception when others then res := res || pg_temp.r('C3 A housemate cannot list reviews through this job', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select count(*) into n from public.tradesperson_reviews(v_job) r where r.id = v_review and r.author_label = 'Sean D. · Tenant';
  res := res || pg_temp.r('C4 The landlord sees the tradesperson''s reviews, author shown as "First L."', n = 1, n::text);

  perform pg_temp.admin(); perform pg_temp.login(declan);
  perform public.leave_review(v_job, 'landlord', 5, 'Clear access instructions.');
  perform public.leave_review(v_job, 'tenant', 4, 'Was home as agreed.');
  select count(*) into n from public.my_reviews() r where r.id = v_review;
  res := res || pg_temp.r('C5 The tradesperson sees reviews about their business', n = 1, n::text);
  perform public.reply_to_review(v_review, 'Thanks Sean!');
  begin
    perform public.reply_to_review(v_review, 'Again');
    res := res || pg_temp.r('C6 Only one reply per review', false, 'replied');
  exception when others then res := res || pg_temp.r('C6 Only one reply per review', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select count(*) into n from public.my_reviews() r where r.subject_kind = 'tenant' and r.job_code = v_code;
  res := res || pg_temp.r('C7 The tenant sees the review about them', n = 1, n::text);
  begin
    perform public.reply_to_review(v_review, 'Replying to my own review');
    res := res || pg_temp.r('C8 You cannot reply to a review you wrote about someone else', false, 'replied');
  exception when others then res := res || pg_temp.r('C8 You cannot reply to a review you wrote about someone else', sqlerrm = 'Only the person reviewed can reply', 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_review := public.leave_review(v_job, 'tradesperson', 4, 'Good work.');
  begin
    perform public.reply_to_review(v_review, 'Replying to myself');
    res := res || pg_temp.r('C9 The landlord cannot reply to their own review of a tradesperson (no reply yet)', false, 'replied');
  exception when others then res := res || pg_temp.r('C9 The landlord cannot reply to their own review of a tradesperson (no reply yet)', sqlerrm = 'Only the person reviewed can reply', 'blocked: ' || sqlerrm);
  end;

  -- D. Property history
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select * into x from public.property_history(p1) h where h.job_id = v_job;
  res := res || pg_temp.r('D1 The owner sees the finished job with evidence and the amount paid',
    x.evidence_count = 2 and x.paid_pence > 0 and x.business_name is not null, x.evidence_count || ' files, ' || coalesce(x.paid_pence::text, 'no amount'));
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  select * into x from public.property_history(p1) h where h.job_id = v_job;
  res := res || pg_temp.r('D2 A manager sees the history but not the amount paid', x.job_id is not null and x.paid_pence is null, coalesce(x.paid_pence::text, 'hidden'));
  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.property_history(p1);
    res := res || pg_temp.r('D3 A tenant cannot see the property''s repair history', false, 'read');
  exception when others then res := res || pg_temp.r('D3 A tenant cannot see the property''s repair history', true, 'blocked: ' || sqlerrm);
  end;

  -- F. NULL checks fixed (reporter deleted; worker invite not yet accepted)
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select r2.issue_id into v_issue from public.report_issue(p1, room1, 'painting', 'Scuffed paint on the landing wall.') r2;
  perform pg_temp.admin();
  update public.issues set reported_by = null where id = v_issue;
  perform pg_temp.login(erin);
  begin
    perform public.cancel_issue(v_issue);
    res := res || pg_temp.r('F1 Nobody else can cancel a report whose reporter left', false, 'cancelled');
  exception when others then res := res || pg_temp.r('F1 Nobody else can cancel a report whose reporter left', sqlerrm = 'Not allowed', 'blocked: ' || sqlerrm);
  end;
  perform pg_temp.admin();
  insert into public.worker_links (id, business_id, invited_email, added_via, status)
  values ('70000000-0000-4000-a000-000000000099', '50000000-0000-4000-a000-000000000001', 'someone@example.com', 'company_upload', 'invited');
  perform pg_temp.login(erin);
  begin
    perform public.end_worker_link('70000000-0000-4000-a000-000000000099');
    res := res || pg_temp.r('F2 A stranger cannot end a worker invite nobody has accepted', false, 'ended');
  exception when others then res := res || pg_temp.r('F2 A stranger cannot end a worker invite nobody has accepted', sqlerrm = 'Not allowed', 'blocked: ' || sqlerrm);
  end;

  -- E. Gas jobs need the full evidence and the Gas Safe ID
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  select r2.issue_id, r2.job_id into v_gas_issue, v_gas from public.report_issue(p1, null, 'gas', 'Annual gas boiler service needed.') r2;
  perform pg_temp.admin(); select job_code into v_code from public.jobs where id = v_gas;
  perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o where o.job_code = v_code;
  perform public.respond_to_offer(v_offer, true);
  v_quote := public.send_quote(v_gas, 'service_fee', '[{"description":"Boiler service","quantity":1,"unit_price_pence":11000}]', 'tomorrow');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into public.job_evidence (job_id, kind, file_path) values
    (v_gas, 'before_photo', v_gas_issue || '/evidence/b.jpg'), (v_gas, 'after_photo', v_gas_issue || '/evidence/a.jpg');
  begin
    perform public.complete_job(v_gas);
    res := res || pg_temp.r('E1 A gas job needs part photo, invoice, certificate and Gas Safe ID', false, 'closed');
  exception when others then res := res || pg_temp.r('E1 A gas job needs part photo, invoice, certificate and Gas Safe ID',
    sqlerrm like '%batch number%' and sqlerrm like '%invoice%' and sqlerrm like '%certificate%' and sqlerrm like '%Gas Safe ID%', 'blocked: ' || sqlerrm);
  end;
  begin
    insert into public.job_evidence (job_id, kind, file_path) values (v_gas, 'part_photo', v_gas_issue || '/evidence/p.jpg');
    res := res || pg_temp.r('E2 A part photo must have its batch number', false, 'inserted');
  exception when others then res := res || pg_temp.r('E2 A part photo must have its batch number', true, 'blocked: ' || sqlerrm);
  end;
  insert into public.job_evidence (job_id, kind, file_path, batch_number) values (v_gas, 'part_photo', v_gas_issue || '/evidence/p.jpg', 'BX-2291');
  insert into public.job_evidence (job_id, kind, file_path) values
    (v_gas, 'supplier_invoice', v_gas_issue || '/evidence/inv.pdf'), (v_gas, 'certificate', v_gas_issue || '/evidence/cert.pdf');
  perform public.complete_job(v_gas, '5551234');
  select status::text into t from public.jobs where id = v_gas;
  res := res || pg_temp.r('E3 With everything added, the gas job closes', t = 'closed', t);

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
