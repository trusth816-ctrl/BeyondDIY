/**
 * Quotes, placeholder payments, the dispute rule and payouts.
 * NO REAL MONEY MOVES: payments are placeholders until a provider (PayPal) is added.
 * All sums are done by the database; the app only shows them.
 */
import { supabase } from '@/lib/supabase';

export type QuoteKind = 'service_fee' | 'parts' | 'video_fix';

export const KIND_LABELS: Record<QuoteKind, string> = { service_fee: 'Service fee', parts: 'Parts', video_fix: 'Fixed on the video call' };
export type QuoteStatus = 'submitted' | 'accepted' | 'declined' | 'withdrawn';
export type AttendWindow = 'today' | 'tomorrow' | 'this_week';

export const ATTEND_LABELS: Record<AttendWindow, string> = { today: 'Today', tomorrow: 'Tomorrow', this_week: 'This week' };

export type QuoteLine = { lineNo: number; description: string; quantity: number; unitPence: number; totalPence: number };

export type Quote = {
  id: string;
  kind: QuoteKind;
  status: QuoteStatus;
  subtotal: number;
  commissionBps: number;
  commission: number;
  total: number;
  attendWindow: AttendWindow | null;
  note: string | null;
  declineReason: string | null;
  submittedAt: string;
  lines: QuoteLine[];
};

export type Payment = {
  quoteId: string;
  status: 'held' | 'awaiting_invoice' | 'paid_out' | 'released' | 'partly_refunded' | 'refunded';
  amount: number;
  tradespersonShare: number;
  platformShare: number;
  refunded: number;
};

export type Dispute = { kept: number; tradespersonShare: number; platformShare: number; refunded: number; paid: number; reason: string; createdAt: string };

export type JobMoney = { quotes: Quote[]; payments: Payment[]; dispute: Dispute | null; keepBps: number };

type QuoteRow = {
  id: string;
  kind: QuoteKind;
  status: QuoteStatus;
  subtotal_pence: number;
  commission_bps: number;
  commission_pence: number;
  total_pence: number;
  attend_window: AttendWindow | null;
  note: string | null;
  decline_reason: string | null;
  submitted_at: string;
  quote_lines: { line_no: number; description: string; quantity: number; unit_price_pence: number; line_total_pence: number }[] | null;
};

const toQuote = (r: QuoteRow): Quote => ({
  id: r.id,
  kind: r.kind,
  status: r.status,
  subtotal: r.subtotal_pence,
  commissionBps: r.commission_bps,
  commission: r.commission_pence,
  total: r.total_pence,
  attendWindow: r.attend_window,
  note: r.note,
  declineReason: r.decline_reason,
  submittedAt: r.submitted_at,
  lines: (r.quote_lines ?? [])
    .sort((a, b) => a.line_no - b.line_no)
    .map((l) => ({ lineNo: l.line_no, description: l.description, quantity: Number(l.quantity), unitPence: l.unit_price_pence, totalPence: l.line_total_pence })),
});

const QUOTE_COLUMNS =
  'id, kind, status, subtotal_pence, commission_bps, commission_pence, total_pence, attend_window, note, decline_reason, submitted_at, quote_lines(line_no, description, quantity, unit_price_pence, line_total_pence)';

/** Everything about money on one job that the signed-in person is allowed to see. */
export async function loadJobMoney(jobId: string): Promise<JobMoney> {
  const [q, p, d, s] = await Promise.all([
    supabase.from('quotes').select(QUOTE_COLUMNS).eq('job_id', jobId).order('submitted_at'),
    supabase.from('payments').select('quote_id, status, amount_pence, tradesperson_share_pence, platform_share_pence, refunded_pence').eq('job_id', jobId),
    supabase.from('disputes').select('kept_pence, tradesperson_share_pence, platform_share_pence, refunded_pence, service_paid_pence, reason, created_at').eq('job_id', jobId).maybeSingle(),
    supabase.from('app_settings').select('int_value').eq('key', 'dispute_keep_bps').maybeSingle(),
  ]);
  if (q.error) throw q.error;
  return {
    quotes: ((q.data ?? []) as unknown as QuoteRow[]).map(toQuote),
    payments: (p.data ?? []).map((r) => ({
      quoteId: r.quote_id as string,
      status: r.status as Payment['status'],
      amount: r.amount_pence as number,
      tradespersonShare: r.tradesperson_share_pence as number,
      platformShare: r.platform_share_pence as number,
      refunded: r.refunded_pence as number,
    })),
    dispute: d.data
      ? {
          kept: d.data.kept_pence as number,
          tradespersonShare: d.data.tradesperson_share_pence as number,
          platformShare: d.data.platform_share_pence as number,
          refunded: d.data.refunded_pence as number,
          paid: d.data.service_paid_pence as number,
          reason: d.data.reason as string,
          createdAt: d.data.created_at as string,
        }
      : null,
    keepBps: (s.data?.int_value as number | undefined) ?? 3500,
  };
}

export async function loadQuote(quoteId: string): Promise<(Quote & { jobId: string }) | null> {
  const { data, error } = await supabase.from('quotes').select(`job_id, ${QUOTE_COLUMNS}`).eq('id', quoteId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...toQuote(data as unknown as QuoteRow), jobId: (data as { job_id: string }).job_id };
}

export type NewLine = { description: string; quantity: number; unitPence: number };

export async function sendQuote(jobId: string, kind: QuoteKind, lines: NewLine[], attend: AttendWindow | null, note: string | null): Promise<void> {
  const { error } = await supabase.rpc('send_quote', {
    p_job_id: jobId,
    p_kind: kind,
    p_lines: lines.map((l) => ({ description: l.description.trim(), quantity: l.quantity, unit_price_pence: l.unitPence })),
    p_attend_window: attend,
    p_note: note?.trim() || null,
    p_vat_included_pence: null,
  });
  if (error) throw error;
}

export async function withdrawQuote(quoteId: string): Promise<void> {
  const { error } = await supabase.rpc('withdraw_quote', { p_quote_id: quoteId });
  if (error) throw error;
}

/** Accept (placeholder payment) or decline. Service fees need the dispute rule accepted. */
export async function decideQuote(quoteId: string, accept: boolean, disputeTermsAccepted: boolean, reason: string | null): Promise<void> {
  const { error } = await supabase.rpc('decide_quote', {
    p_quote_id: quoteId,
    p_accept: accept,
    p_dispute_terms_accepted: disputeTermsAccepted,
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
}

export type DisputePreview = { paid: number; kept: number; tradesperson: number; platform: number; refunded: number; keepBps: number; commissionBps: number };

export async function loadDisputePreview(jobId: string): Promise<DisputePreview | null> {
  const { data, error } = await supabase.rpc('dispute_preview', { p_job_id: jobId });
  if (error) throw error;
  const r = (data as { paid_pence: number; kept_pence: number; tradesperson_pence: number; platform_pence: number; refunded_pence: number; keep_bps: number; commission_bps: number }[] | null)?.[0];
  return r
    ? { paid: r.paid_pence, kept: r.kept_pence, tradesperson: r.tradesperson_pence, platform: r.platform_pence, refunded: r.refunded_pence, keepBps: r.keep_bps, commissionBps: r.commission_bps }
    : null;
}

export async function settleDispute(jobId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('settle_dispute', { p_job_id: jobId, p_reason: reason.trim() });
  if (error) throw error;
}

export type PayoutRow = { jobId: string; jobCode: string; category: string; kind: QuoteKind; status: Payment['status']; amount: number; updatedAt: string };

export async function loadPayouts(): Promise<PayoutRow[]> {
  const { data, error } = await supabase.rpc('my_payouts');
  if (error) throw error;
  return ((data ?? []) as { job_id: string; job_code: string; category: string; kind: QuoteKind; status: Payment['status']; amount_pence: number; updated_at: string }[]).map((r) => ({
    jobId: r.job_id,
    jobCode: r.job_code,
    category: r.category,
    kind: r.kind,
    status: r.status,
    amount: r.amount_pence,
    updatedAt: r.updated_at,
  }));
}

/** Plain words for a payment, from the landlord's side. */
export function paymentLine(p: Payment, kind: QuoteKind, tradespersonFirstName: string): string {
  switch (p.status) {
    case 'held':
      return 'Held until the job is done';
    case 'awaiting_invoice':
      return `Paid to ${tradespersonFirstName} once the supplier invoice is uploaded`;
    case 'paid_out':
      return `Paid to ${tradespersonFirstName}`;
    case 'released':
      return 'Job done: released';
    case 'partly_refunded':
      return 'Settled by the standard rule';
    case 'refunded':
      return 'Refunded';
    default:
      return kind === 'parts' ? 'Parts' : 'Service fee';
  }
}
