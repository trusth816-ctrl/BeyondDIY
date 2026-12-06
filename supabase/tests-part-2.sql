-- =============================================================================
-- Beyond DIY - TESTS for Part 2 (assistant chat log)
-- Run after schema-part-2.sql. All changes are undone. Every row should say PASS.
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
  sean constant uuid := '00000000-0000-4000-a000-000000000004';
  erin constant uuid := '00000000-0000-4000-a000-000000000005';
  res text[] := '{}';
  n int;
begin
  begin

  -- C1: save an exchange exactly as the app does
  perform pg_temp.admin(); perform pg_temp.login(erin);
  insert into public.assistant_messages (role, content, responder) values ('user', 'I can smell gas', 'scripted');
  insert into public.assistant_messages (role, content, responder, reply_kind)
  values ('assistant', 'Possible emergency. Leave the property now...', 'scripted', 'emergency');
  select count(*) into n from public.assistant_messages where reply_kind = 'emergency';
  res := res || pg_temp.r('C1 A question and its emergency answer are saved with their type', n = 1, n || ' rows');

  -- C2: unknown reply kinds are refused
  begin
    insert into public.assistant_messages (role, content, responder, reply_kind) values ('assistant', 'x', 'scripted', 'secret');
    res := res || pg_temp.r('C2 Unknown answer types are refused', false, 'inserted');
  exception when others then res := res || pg_temp.r('C2 Unknown answer types are refused', true, 'blocked: ' || sqlerrm);
  end;

  -- C3: only 'scripted' or 'model' (real AI, Part 12e) labels are accepted
  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    insert into public.assistant_messages (role, content, responder) values ('assistant', 'x', 'human');
    res := res || pg_temp.r('C3 The app cannot label answers as coming from a person', false, 'inserted');
  exception when others then res := res || pg_temp.r('C3 The app cannot label answers as coming from a person', true, 'blocked: ' || sqlerrm);
  end;

  -- C4: cannot write into someone else's chat
  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    insert into public.assistant_messages (profile_id, role, content, responder) values (sean, 'user', 'hi', 'scripted');
    res := res || pg_temp.r('C4 Nobody can add messages to someone else''s chat', false, 'inserted');
  exception when others then res := res || pg_temp.r('C4 Nobody can add messages to someone else''s chat', true, 'blocked: ' || sqlerrm);
  end;

  -- C5: cannot delete someone else's chat (Sean has a demo conversation)
  perform pg_temp.admin(); perform pg_temp.login(erin);
  delete from public.assistant_messages where profile_id = sean;
  get diagnostics n = row_count;
  res := res || pg_temp.r('C5 Nobody can delete someone else''s chat', n = 0, n || ' rows deleted');

  -- C6: CAN delete their own chat
  delete from public.assistant_messages where profile_id = erin;
  get diagnostics n = row_count;
  res := res || pg_temp.r('C6 People can delete their own chat history', n = 2, n || ' rows deleted');

  -- C7: Sean's chat is untouched and still private
  perform pg_temp.admin();
  select count(*) into n from public.assistant_messages where profile_id = sean;
  res := res || pg_temp.r('C7 Sean''s demo chat is still there', n >= 2, n || ' rows');
  perform pg_temp.login(erin);
  select count(*) into n from public.assistant_messages;
  res := res || pg_temp.r('C8 People still see only their own chat', n = 0, n || ' visible');

  -- C9: user messages cannot carry a reply kind
  perform pg_temp.admin(); perform pg_temp.login(erin);
  begin
    insert into public.assistant_messages (role, content, responder, reply_kind) values ('user', 'x', 'scripted', 'answer');
    res := res || pg_temp.r('C9 Only assistant messages carry an answer type', false, 'inserted');
  exception when others then res := res || pg_temp.r('C9 Only assistant messages carry an answer type', true, 'blocked: ' || sqlerrm);
  end;

  -- C10: the 90-day clean-up works
  perform pg_temp.admin();
  update public.assistant_messages set created_at = now() - interval '91 days' where profile_id = sean;
  perform private.purge_old_chat();
  select count(*) into n from public.assistant_messages where profile_id = sean;
  res := res || pg_temp.r('C10 Messages older than 90 days are removed by the clean-up', n = 0, n || ' left');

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
