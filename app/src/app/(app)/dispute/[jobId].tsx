import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { loadDisputePreview, settleDispute } from '@/features/money/api';
import { MoneyRow } from '@/features/money/parts';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { formatBps, formatPence } from '@/lib/money';
import { Alert } from '@/lib/alert';

/** "We couldn't agree": the standard rule, after the visit and before the work. Landlord or tradesperson. */
export default function DisputeScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const { profile } = useAuth();
  const isTrade = profile?.account_type === 'tradesperson';
  const q = useQuery(() => loadDisputePreview(jobId));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (q.loading && !q.data) {
    return (
      <Screen title="We couldn’t agree" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="We couldn’t agree" back>
        <ErrorState message={q.error ?? 'The standard rule doesn’t apply to this job.'} />
      </Screen>
    );
  }
  const p = q.data;

  function confirm() {
    const r = reason.trim();
    if (r.length < 5) return setError('Tell us briefly why (at least 5 characters).');
    if (r.length > 1000) return setError('Keep it under 1000 characters.');
    Alert.alert('End the job with the standard rule?', 'This can’t be undone. The job ends before any work is done.', [
      { text: 'Go back', style: 'cancel' },
      {
        text: 'End the job',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          setError(null);
          settleDispute(jobId, r)
            .then(() => setDone(true))
            .catch((e: unknown) => setError(friendlyError(e, 'That didn’t work. Please try again.')))
            .finally(() => setBusy(false));
        },
      },
    ]);
  }

  return (
    <Screen title="We couldn’t agree" subtitle={done ? 'Ended before the work' : 'After the visit, before the work'} back={!done}>
      {error ? <Banner text={error} /> : null}
      {done ? <Banner tone="verified" text="✓ Done. The job has ended with the standard rule." /> : null}
      <Card animate={false}>
        <MoneyRow label="Paid (fee + commission)" pence={p.paid} />
        <MoneyRow label={`Kept: ${formatBps(p.keepBps)} of the service fee`} pence={p.kept} />
        <AppText variant="small">
          {formatPence(p.tradesperson)} to the tradesperson · {formatPence(p.platform)} to Beyond DIY ({formatBps(p.commissionBps)})
        </AppText>
        <MoneyRow label={isTrade ? 'Refunded to the customer' : 'Refunded to you'} pence={p.refunded} strong />
        <AppText variant="small">The refund includes the commission. Parts are only charged if a parts quote was accepted.</AppText>
      </Card>
      {isTrade ? <AppText variant="bodyBold">You receive {formatPence(p.tradesperson)}.</AppText> : null}

      {done ? (
        <>
          <Button label="Back to the job" onPress={() => router.back()} />
          <Button label="Report a concern" kind="secondary" icon="shield-outline" onPress={() => router.push({ pathname: '/concern', params: { jobId } })} />
        </>
      ) : (
        <>
          <TextField label="What happened?" value={reason} onChangeText={setReason} multiline maxLength={1000} hint="Both sides can see this. Keep it factual." />
          <AppText variant="small">Problems after the work has started are handled by our team, not by this rule. (confirm wording with solicitor)</AppText>
          <Button label="End the job with the standard rule" kind="secondary" onPress={confirm} loading={busy} />
        </>
      )}
    </Screen>
  );
}
