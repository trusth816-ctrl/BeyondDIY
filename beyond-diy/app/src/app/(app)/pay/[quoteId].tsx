import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Checkbox } from '@/components/ui';
import { loadTradesperson } from '@/features/jobs/api';
import { decideQuote, loadJobMoney, loadQuote } from '@/features/money/api';
import { DisputeRuleText, MoneyRow } from '@/features/money/parts';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { disputeSplit, formatBps, formatPence } from '@/lib/money';

/**
 * Pay for an accepted quote. PLACEHOLDER: no money moves in the demo. When a
 * payment provider (PayPal) is added, it holds the money, not Beyond DIY.
 */
export default function PayScreen() {
  const { quoteId } = useLocalSearchParams<{ quoteId: string }>();
  const q = useQuery(async () => {
    const quote = await loadQuote(quoteId);
    if (!quote) return null;
    const [money, person] = await Promise.all([loadJobMoney(quote.jobId), loadTradesperson(quote.jobId).catch(() => null)]);
    return { quote, keepBps: money.keepBps, who: person?.name.split(' ')[0] ?? 'The tradesperson' };
  });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Pay" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Pay" back>
        <ErrorState message={q.error ?? 'This quote is not available.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const { quote, keepBps, who } = q.data;
  const isFee = quote.kind === 'service_fee';
  const split = disputeSplit(quote.subtotal, quote.total, keepBps, quote.commissionBps);

  if (quote.status !== 'submitted') {
    return (
      <Screen title="Pay" back>
        <Banner tone="tint" text="This quote has already been decided." />
        <Button label="Back" kind="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  async function pay() {
    if (isFee && !agreed) return setError('Please read and tick how disputes are settled.');
    setBusy(true);
    setError(null);
    try {
      await decideQuote(quote.id, true, isFee && agreed, null);
      router.back();
    } catch (e) {
      setError(friendlyError(e, 'The payment didn’t go through. Nothing was charged. Please try again.'));
      setBusy(false);
    }
  }

  return (
    <Screen title={`Pay ${formatPence(quote.total)}`} subtitle={isFee ? 'Held safely until the job is done' : `Parts for ${who}`} back>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <MoneyRow label={isFee ? 'Service fee' : 'Parts price'} pence={quote.subtotal} />
        <MoneyRow label={`Beyond DIY commission (${formatBps(quote.commissionBps)})`} pence={quote.commission} muted />
        <MoneyRow label="Total" pence={quote.total} strong />
      </Card>

      {isFee ? (
        <Card tone="outline" animate={false}>
          <AppText variant="bodyBold">If you can’t agree</AppText>
          <DisputeRuleText p={{ ...split, keepBps, commissionBps: quote.commissionBps }} who={who} />
          <Checkbox checked={agreed} onChange={setAgreed} label="I’ve read how disputes are settled and I agree (confirm wording)" />
        </Card>
      ) : (
        <AppText variant="small">
          {who} receives the full {formatPence(quote.subtotal)} once the supplier invoice is uploaded.
        </AppText>
      )}

      <Card tone="grey" animate={false}>
        <AppText variant="bodyBold">Pay with: PayPal (placeholder)</AppText>
        <AppText variant="small">Demo only: no money moves and nothing is charged. A real payment provider will be added before launch.</AppText>
      </Card>
      <Button label={`Pay ${formatPence(quote.total)} (demo)`} icon="lock-closed" onPress={() => void pay()} loading={busy} disabled={isFee && !agreed} />
      <Button label="Cancel" kind="secondary" onPress={() => router.back()} disabled={busy} />
    </Screen>
  );
}
