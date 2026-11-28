-- =============================================================================
-- Beyond DIY - TESTS for Part 5 (report a problem, approve or decline)
-- Run after schema-part-5.sql. All changes are undone. Every row should say PASS.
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
  p1 constant uuid := '10000000-0000-4000-a000-000000000001';
  p3 constant uuid := '10000000-0000-4000-a000-000000000003';
  room1 constant uuid := '20000000-0000-4000-a000-000000000001';
  res text[] := '{}';
  n int; t text; x record; v_issue uuid; v_issue2 uuid; v_job uuid;
begin
  begin

  -- A. Reporting
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select * into x from public.report_issue(p1, room1, 'plumbing', 'Water dripping from the pipe under the kitchen sink.');
  v_issue := x.issue_id;
  res := res || pg_temp.r('A1 A tenant''s report waits for the landlord', x.status = 'awaiting_approval' and x.job_id is null, x.status::text);

  begin
    perform public.report_issue(p3, null, 'plumbing', 'Trying to report at a house I do not live in.');
    res := res || pg_temp.r('A2 A tenant cannot report at someone else''s property', false, 'reported');
  exception when others then res := res || pg_temp.r('A2 A tenant cannot report at someone else''s property', true, 'blocked: ' || sqlerrm);
  end;

  select * into x from public.report_issue(p1, room1, 'plumbing', 'There is a strong smell of gas in the kitchen.');
  res := res || pg_temp.r('A3 A gas smell skips approval, becomes a gas emergency and creates a job',
    x.status = 'approved' and x.is_emergency and x.emergency_kind = 'gas' and x.job_id is not null
      and (select category_code from public.issues where id = x.issue_id) = 'gas', x.emergency_kind);

  -- B. Photos
  begin
    insert into public.issue_photos (issue_id, file_path) values (v_issue, 'someone-else/photo.jpg');
    res := res || pg_temp.r('B1 A photo outside the report''s own folder is refused', false, 'inserted');
  exception when others then res := res || pg_temp.r('B1 A photo outside the report''s own folder is refused', true, 'blocked: ' || sqlerrm);
  end;

  begin
    insert into public.issue_photos (issue_id, file_path) values (v_issue, v_issue || '/../x.jpg');
    res := res || pg_temp.r('B2 A path with ".." is refused', false, 'inserted');
  exception when others then res := res || pg_temp.r('B2 A path with ".." is refused', true, 'blocked: ' || sqlerrm);
  end;

  insert into public.issue_photos (issue_id, file_path) values (v_issue, v_issue || '/photo-1.jpg');
  select count(*) into n from public.issue_photos where issue_id = v_issue;
  res := res || pg_temp.r('B3 The reporter can add a photo in the right folder', n = 1, n::text);

  insert into public.issue_photos (issue_id, file_path)
  select v_issue, v_issue || '/photo-' || g || '.jpg' from generate_series(2, 6) g;
  begin
    insert into public.issue_photos (issue_id, file_path) values (v_issue, v_issue || '/photo-7.jpg');
    res := res || pg_temp.r('B4 A 7th photo is refused (6 max)', false, 'inserted');
  exception when others then res := res || pg_temp.r('B4 A 7th photo is refused (6 max)', true, 'blocked: ' || sqlerrm);
  end;

  -- Another tenant in the same house
  perform pg_temp.admin(); perform pg_temp.login(erin);
  select count(*) into n from public.issues where id = v_issue;
  res := res || pg_temp.r('B5 A housemate cannot see another tenant''s report', n = 0, n::text);
  select count(*) into n from public.issue_photos where issue_id = v_issue;
  res := res || pg_temp.r('B6 A housemate cannot see its photos', n = 0, n::text);
  begin
    insert into public.issue_photos (issue_id, file_path) values (v_issue, v_issue || '/sneaky.jpg');
    res := res || pg_temp.r('B7 A housemate cannot add photos to it', false, 'inserted');
  exception when others then res := res || pg_temp.r('B7 A housemate cannot add photos to it', sqlerrm = 'Not allowed', 'blocked: ' || sqlerrm);
  end;

  -- C. Cancelling
  begin
    perform public.cancel_issue(v_issue);
    res := res || pg_temp.r('C1 A housemate cannot cancel someone else''s report', false, 'cancelled');
  exception when others then res := res || pg_temp.r('C1 A housemate cannot cancel someone else''s report', true, 'blocked: ' || sqlerrm);
  end;
  begin
    perform public.issue_reporter_name(v_issue);
    res := res || pg_temp.r('C2 A housemate cannot read who sent it', false, 'read');
  exception when others then res := res || pg_temp.r('C2 A housemate cannot read who sent it', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(sean);
  perform public.cancel_issue(v_issue);
  select status::text into t from public.issues where id = v_issue;
  res := res || pg_temp.r('C3 The reporter can cancel while it waits for approval', t = 'cancelled', t);

  begin
    insert into public.issue_photos (issue_id, file_path) values (v_issue, v_issue || '/late.jpg');
    res := res || pg_temp.r('C4 Photos cannot be added to a cancelled report', false, 'inserted');
  exception when others then res := res || pg_temp.r('C4 Photos cannot be added to a cancelled report', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  begin
    perform public.decide_issue(v_issue, true);
    res := res || pg_temp.r('C5 A cancelled report cannot be approved', false, 'approved');
  exception when others then res := res || pg_temp.r('C5 A cancelled report cannot be approved', true, 'blocked: ' || sqlerrm);
  end;

  -- D. Approving and declining
  perform pg_temp.admin(); perform pg_temp.login(sean);
  select x2.issue_id into v_issue2 from public.report_issue(p1, room1, 'not_sure', 'The window in my room will not close properly.') x2;
  begin
    perform public.decide_issue(v_issue2, true, 'carpentry');
    res := res || pg_temp.r('D1 A tenant cannot approve their own report', false, 'approved');
  exception when others then res := res || pg_temp.r('D1 A tenant cannot approve their own report', true, 'blocked: ' || sqlerrm);
  end;

  perform pg_temp.admin(); perform pg_temp.login(aoife);
  t := public.issue_reporter_name(v_issue2);
  res := res || pg_temp.r('D2 The landlord sees who sent the report', t = 'Sean Doherty', t);
  v_job := public.decide_issue(v_issue2, true, 'carpentry');
  res := res || pg_temp.r('D3 The landlord approves a "not sure" report with a category, and a job is created',
    v_job is not null and (select category_code from public.issues where id = v_issue2) = 'carpentry', coalesce(v_job::text, 'no job'));

  perform pg_temp.admin(); perform pg_temp.login(sean);
  begin
    perform public.cancel_issue(v_issue2);
    res := res || pg_temp.r('D4 An approved report cannot be cancelled by the tenant', false, 'cancelled');
  exception when others then res := res || pg_temp.r('D4 An approved report cannot be cancelled by the tenant', true, 'blocked: ' || sqlerrm);
  end;

  select x2.issue_id into v_issue2 from public.report_issue(p1, null, 'painting', 'Paint is peeling in the hallway near the front door.') x2;
  perform pg_temp.admin(); perform pg_temp.login(niamh);
  perform public.decide_issue(v_issue2, false, null, 'Booked for the planned redecoration in spring.');
  select status::text || ': ' || coalesce(decline_reason, '') into t from public.issues where id = v_issue2;
  res := res || pg_temp.r('D5 An assigned manager can decline with a reason', t like 'declined: Booked%', t);

  perform pg_temp.admin(); perform pg_temp.login(sean);
  select decline_reason into t from public.issues where id = v_issue2;
  res := res || pg_temp.r('D6 The tenant can see why it was declined', t like 'Booked%', t);

  -- E. Report limit (set to 5 for this test). Emergencies are never limited.
  perform pg_temp.admin();
  update public.app_settings set int_value = 5 where key = 'max_reports_per_hour';
  perform pg_temp.login(sean);
  select count(*) into n from public.issues where reported_by = sean and not is_emergency and created_at > now() - interval '1 hour';
  for i in (n + 1)..5 loop
    perform public.report_issue(p1, null, 'flooring', 'Loose floorboard number ' || i || ' on the landing.');
  end loop;
  begin
    perform public.report_issue(p1, null, 'flooring', 'One report too many for this hour.');
    res := res || pg_temp.r('E1 Too many reports in an hour are refused', false, 'reported');
  exception when others then res := res || pg_temp.r('E1 Too many reports in an hour are refused', true, 'blocked: ' || sqlerrm);
  end;
  select * into x from public.report_issue(p1, null, 'electrical', 'Sparks are coming out of the socket in the kitchen.');
  res := res || pg_temp.r('E2 An emergency still goes through after the limit', x.is_emergency and x.status = 'approved', coalesce(x.emergency_kind, 'none'));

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
