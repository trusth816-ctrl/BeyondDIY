-- =============================================================================
-- Beyond DIY - database update for Part 7 (quotes, placeholder payments, payouts)
-- Run AFTER schema-part-6.sql. Does not delete any data. Safe to run more than once.
-- Prices, commission, holding, parts and the dispute rule have been in the
-- database since Part 0.2. This part adds what the screens need.
-- NO REAL MONEY MOVES: payments are placeholders until a provider (PayPal) is added.
-- =============================================================================

begin;

-- 1. When the tradesperson can attend, and an optional note to the landlord.
alter table public.quotes add column if not exists attend_window text
  check (attend_window is null or attend_window in ('today', 'tomorrow', 'this_week'));
alter table public.quotes add column if not exists note text
  check (note is null or length(note) <= 500);

-- Send a quote with those details. Uses the Part 0.2 rules for prices and commission.
create or replace function public.send_quote(
  p_job_id uuid, p_kind public.quote_kind, p_lines jsonb,
  p_attend_window text default null, p_note text default null, p_vat_included_pence integer default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_quote uuid;
begin
  if p_attend_window is not null and p_attend_window not in ('today', 'tomorrow', 'this_week') then
    raise exception 'Choose when you can attend' using errcode = '22023';
  end if;
  if p_kind = 'service_fee' and p_attend_window is null then
    raise exception 'Choose when you can attend' using errcode = '22023';
  end if;
  if p_note is not null and length(p_note) > 500 then
    raise exception 'Keep the note under 500 characters' using errcode = '22023';
  end if;
  v_quote := public.submit_quote(p_job_id, p_kind, p_lines, p_vat_included_pence);
  update public.quotes set attend_window = p_attend_window, note = nullif(trim(p_note), '') where id = v_quote;
  return v_quote;
end $$;

-- 2. The tradesperson can take back a quote that hasn't been decided yet (e.g. a typo).
create or replace function public.withdraw_quote(p_quote_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_quote public.quotes%rowtype;
begin
  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found or not private.is_business_owner_on_job(v_quote.job_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_quote.status <> 'submitted' then
    raise exception 'Only a quote that is waiting for a decision can be taken back' using errcode = '23514';
  end if;
  update public.quotes set status = 'withdrawn', decided_at = now() where id = p_quote_id;
  update public.jobs
  set status = case when v_quote.kind = 'service_fee' then 'accepted' else 'service_fee_held' end::public.job_status,
      updated_at = now()
  where id = v_quote.job_id;
end $$;

-- 3. What the standard rule would do, shown BEFORE anyone confirms it.
--    Exactly the same sums as settle_dispute.
create or replace function public.dispute_preview(p_job_id uuid)
returns table (paid_pence integer, kept_pence integer, tradesperson_pence integer, platform_pence integer,
               refunded_pence integer, keep_bps integer, commission_bps integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_job public.jobs%rowtype; v_quote public.quotes%rowtype; v_pay public.payments%rowtype; v_kept integer; v_platform integer;
begin
  select * into v_job from public.jobs where id = p_job_id;
  if not found or not (private.owns_property(private.job_property(p_job_id)) or private.is_business_owner_on_job(p_job_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_job.status not in ('service_fee_held', 'parts_quoted') then
    raise exception 'The standard rule applies only after the visit and before the work is agreed' using errcode = '23514';
  end if;
  select * into v_quote from public.quotes where job_id = p_job_id and kind = 'service_fee' and status = 'accepted';
  select * into v_pay from public.payments where quote_id = v_quote.id and status = 'held';
  if v_pay.id is null then
    raise exception 'No held service fee found' using errcode = '23514';
  end if;
  v_kept := private.pct_round(v_quote.subtotal_pence, private.setting('dispute_keep_bps'));
  v_platform := private.pct_round(v_kept, v_quote.commission_bps);
  return query select v_pay.amount_pence, v_kept, v_kept - v_platform, v_platform, v_pay.amount_pence - v_kept,
                      private.setting('dispute_keep_bps'), v_quote.commission_bps;
end $$;

-- 4. A tradesperson's money: held, waiting for an invoice, paid. Shows what THEY
--    receive (their full price), not the landlord's total.
create or replace function public.my_payouts()
returns table (job_id uuid, job_code text, category text, kind public.quote_kind, status public.payment_status,
               amount_pence integer, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select j.id, j.job_code, c.label, q.kind, pay.status,
         case when pay.status in ('held', 'awaiting_invoice') then q.subtotal_pence else pay.tradesperson_share_pence end,
         pay.updated_at
  from public.payments pay
  join public.quotes q on q.id = pay.quote_id
  join public.jobs j on j.id = pay.job_id
  join public.issues i on i.id = j.issue_id
  join public.issue_categories c on c.code = i.category_code
  join public.trade_businesses b on b.id = j.assigned_business_id
  where b.owner_profile_id = (select auth.uid())
  order by pay.updated_at desc
  limit 200
$$;

-- Keep payments.updated_at accurate (used for "Recent" in payouts).
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists touch_payments on public.payments;
create trigger touch_payments before update on public.payments
  for each row execute function private.touch_updated_at();

revoke execute on function public.send_quote(uuid, public.quote_kind, jsonb, text, text, integer) from public, anon;
revoke execute on function public.withdraw_quote(uuid) from public, anon;
revoke execute on function public.dispute_preview(uuid) from public, anon;
revoke execute on function public.my_payouts() from public, anon;
grant execute on function public.send_quote(uuid, public.quote_kind, jsonb, text, text, integer) to authenticated;
grant execute on function public.withdraw_quote(uuid) to authenticated;
grant execute on function public.dispute_preview(uuid) to authenticated;
grant execute on function public.my_payouts() to authenticated;

commit;
