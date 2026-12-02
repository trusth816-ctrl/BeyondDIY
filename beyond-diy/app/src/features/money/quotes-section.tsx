import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { SectionTitle } from '@/components/form';
import { ErrorState } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, TextField } from '@/components/ui';
import { loadTradesperson } from '@/features/jobs/api';
import { useInterval } from '@/hooks/use-interval';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { disputeSplit, formatPence } from '@/lib/money';

import { ATTEND_LABELS, decideQuote, KIND_LABELS, loadJobMoney, paymentLine, type Quote } from './api';
import { DisputeRuleText, MoneyRow, QuoteBreakdown } from './parts';

const DONE = ['closed', 'settled_by_dispute_rule', 'cancelled'];

/**
 * Prices on a report page (landlord side only: tenants never see prices).
 * Owners and homeowners accept or decline; managers and team members can only look.
 */
export function QuotesSection({ jobId, jobStatus, canApprove, onChanged }: { jobId: string; jobStatus: string; canApprove: boolean; onChanged: () => void }) {
  const q = useQuery(async () => {
    const [money, person] = await Promise.all([loadJobMoney(jobId), loadTradesperson(jobId).catch(() => null)]);
    return { money, who: person?.name.split(' ')[0] ?? 'The tradesperson' };
  });
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Check for a new quote every 15 seconds while the job is open.
  useInterval(q.reload, 15000, !DONE.includes(jobStatus));
  const signature = q.data ? q.data.money.quotes.map((x) => `${x.id}:${x.status}`).join(',') : null;
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (signature !== null && last.current !== null && last.current !== signature) onChanged();
    if (signature !== null) last.current = signature;
  }, [signature, onChanged]);

  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!q.data) return null;
  const { money, who } = q.data;
  const live = money.quotes.filter((x) => x.status === 'submitted' || x.status === 'accepted');
  const lastDeclined = [...money.quotes].reverse().find((x) => x.status === 'declined');
  const canDispute = canApprove && (jobStatus === 'service_fee_held' || jobStatus === 'parts_quoted');
  if (money.quotes.length === 0 && !money.dispute) {
    return ['accepted'].includes(jobStatus) ? (
      <>
        <SectionTitle>Prices</SectionTitle>
        <AppText variant="small">{who} will send a service fee quote. You accept or decline every price.</AppText>
      </>
    ) : null;
  }

  async function decline(quote: Quote) {
    setBusy(true);
    setError(null);
    try {
      await decideQuote(quote.id, false, false, reason);
      setDeclining(null);
      setReason('');
      q.reload();
      onChanged();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle hint={canApprove ? 'You accept or decline every price.' : 'Only the property owner can approve prices.'}>Prices</SectionTitle>
      {error ? <Banner text={error} /> : null}

      {money.dispute ? (
        <Card tone="grey" animate={false}>
          <AppText variant="bodyBold">Ended before the work: standard rule used</AppText>
          <MoneyRow label="Paid (fee + commission)" pence={money.dispute.paid} />
          <MoneyRow label="Kept" pence={money.dispute.kept} />
          <MoneyRow label="Refunded" pence={money.dispute.refunded} strong />
          <AppText variant="small">Reason: {money.dispute.reason}</AppText>
        </Card>
      ) : null}

      {live.map((quote) => {
        const pay = money.payments.find((p) => p.quoteId === quote.id);
        const title = quote.kind === 'video_fix' ? 'Video-fix fee (agreed)' : `${KIND_LABELS[quote.kind]} quote`;
        if (quote.status === 'accepted') {
          return (
            <Card key={quote.id} animate={false}>
              <AppText variant="bodyBold">
                {title}: {formatPence(quote.total)}
              </AppText>
              <Chip label={pay ? paymentLine(pay, quote.kind, who) : 'Accepted'} tone={pay?.status === 'held' || pay?.status === 'awaiting_invoice' ? 'teal' : 'verified'} />
            </Card>
          );
        }
        const split = disputeSplit(quote.subtotal, quote.total, money.keepBps, quote.commissionBps);
        return (
          <Card key={quote.id} tone="tint" animate={false}>
            <AppText variant="bodyBold">
              {title} from {who}
            </AppText>
            <QuoteBreakdown quote={quote} who={who} />
            {quote.attendWindow ? <AppText variant="small">Can attend: {ATTEND_LABELS[quote.attendWindow]}</AppText> : null}
            {quote.note ? <AppText variant="small">Note: {quote.note}</AppText> : null}
            {quote.kind === 'service_fee' ? (
              <>
                <AppText variant="small">Held until the job is done.</AppText>
                <DisputeRuleText p={{ ...split, keepBps: money.keepBps, commissionBps: quote.commissionBps }} who={who} />
              </>
            ) : (
              <AppText variant="small">
                {who} receives the full {formatPence(quote.subtotal)} once the supplier invoice is uploaded.
              </AppText>
            )}
            {canApprove ? (
              declining === quote.id ? (
                <>
                  <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={500} multiline hint={`${who} will see this.`} />
                  <Button label={quote.kind === 'parts' ? 'Decline parts' : 'Decline quote'} kind="secondary" loading={busy} onPress={() => void decline(quote)} />
                  <Button label="Back" kind="secondary" onPress={() => setDeclining(null)} />
                </>
              ) : (
                <>
                  <Button label={`Accept and pay ${formatPence(quote.total)}`} icon="card" onPress={() => router.push({ pathname: '/pay/[quoteId]', params: { quoteId: quote.id } })} />
                  <Button label="Decline" kind="secondary" onPress={() => setDeclining(quote.id)} />
                </>
              )
            ) : (
              <AppText variant="small">Waiting for the property owner to decide.</AppText>
            )}
          </Card>
        );
      })}

      {lastDeclined && !live.some((x) => x.kind === lastDeclined.kind) ? (
        <AppText variant="small">
          You declined the {lastDeclined.kind === 'parts' ? 'parts' : 'service fee'} quote{lastDeclined.declineReason ? ` (“${lastDeclined.declineReason}”)` : ''}. {who} can send a new one.
        </AppText>
      ) : null}

      {canDispute ? (
        <Button label="We couldn’t agree" kind="secondary" icon="git-compare-outline" onPress={() => router.push({ pathname: '/dispute/[jobId]', params: { jobId } })} />
      ) : null}
    </>
  );
}
