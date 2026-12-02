-- =============================================================================
-- Beyond DIY - database update for Part 2 (help assistant chat log)
-- Run AFTER schema-part-1.sql. Does not delete any data.
--
--  * Each saved answer records what kind it was (answer, emergency, refusal,
--    concern, fallback), so emergency answers still show their call buttons later.
--  * People can delete their OWN chat history (UK GDPR: control over your data).
--  * The app still cannot label anything as coming from a real AI model.
-- =============================================================================

begin;

alter table public.assistant_messages
  add column if not exists reply_kind text
    check (reply_kind is null or reply_kind in ('answer', 'emergency', 'refusal', 'concern', 'fallback'));

-- Only assistant messages carry a reply kind.
alter table public.assistant_messages drop constraint if exists assistant_messages_reply_kind_role;
alter table public.assistant_messages
  add constraint assistant_messages_reply_kind_role check (reply_kind is null or role = 'assistant');

grant insert (role, content, responder, reply_kind) on public.assistant_messages to authenticated;
grant delete on public.assistant_messages to authenticated;

drop policy if exists chat_delete_own on public.assistant_messages;
create policy chat_delete_own on public.assistant_messages for delete to authenticated
  using (profile_id = (select auth.uid()));

commit;
