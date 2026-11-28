import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { ChoiceChips, SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { EmergencyCard } from '@/features/issues/emergency-card';
import { PhotoStrip } from '@/features/issues/photo-strip';
import { loadTradeJob, updateProgress, type TradeJob } from '@/features/jobs/api';
import { TradeQuotes } from '@/features/money/trade-quotes';
import { TradeEvidence } from '@/features/evidence/trade-evidence';
import { TradeTriage } from '@/features/video/trade-triage';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';

const DONE = ['closed', 'settled_by_dispute_rule', 'cancelled'];
const ETA_OPTIONS = ['10', '20', '30', '45', '60', '90'] as const;

function openMaps(a: NonNullable<TradeJob['address']>) {
  const q = encodeURIComponent([a.line1, a.line2, a.town, a.postcode].filter(Boolean).join(', '));
  const url = Platform.OS === 'ios' ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
  void Linking.openURL(url);
}

/** A job, seen by the tradesperson (or their worker) who accepted it. */
export default function TradeJobPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => loadTradeJob(id));
  const { profile } = useAuth();
  const isOwner = profile?.account_type === 'tradesperson';
  const [eta, setEta] = useState<(typeof ETA_OPTIONS)[number] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Job" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Job" back>
        <ErrorState message={q.error ?? 'This job is not available to you.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const j = q.data;
  const finished = DONE.includes(j.status);

  async function step(name: 'on_way' | 'arrived') {
    if (name === 'on_way' && !eta) return setError('Choose roughly how long until you arrive.');
    setBusy(name);
    setError(null);
    try {
      await updateProgress(j.id, name, name === 'on_way' && eta ? Number(eta) : undefined);
      q.reload();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t save. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen title={j.category} subtitle={`Job ${j.code}`} back refreshing={q.loading} onRefresh={q.reload}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
        {j.isEmergency ? <Chip label="Emergency" tone="emergency" /> : j.isUrgent ? <Chip label="Urgent" tone="attention" /> : null}
        {j.arrivedAt ? <Chip label="Arrived" tone="verified" /> : j.onWayAt ? <Chip label="On the way" /> : null}
        {finished ? <Chip label="Finished" tone="grey" /> : null}
      </View>
      {error ? <Banner text={error} /> : null}
      {j.isEmergency && !finished ? <EmergencyCard kind={j.emergencyKind} /> : null}

      <Card animate={false}>
        <AppText selectable>{j.description}</AppText>
        {j.photos.length ? <PhotoStrip items={j.photos.map((p) => ({ key: p.id, uri: p.url }))} max={6} /> : null}
      </Card>

      <SectionTitle hint="Only shown while the job is open.">Where</SectionTitle>
      {j.address ? (
        <Card animate={false}>
          <AppText variant="bodyBold" selectable>
            {[j.address.line1, j.address.line2].filter(Boolean).join(', ')}
          </AppText>
          <AppText selectable>
            {j.address.town} {j.address.postcode}
          </AppText>
          {j.address.room ? <AppText variant="small">Room: {j.address.room}</AppText> : null}
          {j.customerFirstName ? <AppText variant="small">Reported by {j.customerFirstName}</AppText> : null}
          {j.address.bestVisitTimes ? <AppText variant="small">Best visit times: {j.address.bestVisitTimes}</AppText> : null}
          {j.address.accessNotes ? <AppText variant="small">Access: {j.address.accessNotes}</AppText> : null}
          <Button label="Open in Maps" kind="secondary" icon="navigate" onPress={() => openMaps(j.address!)} />
        </Card>
      ) : (
        <AppText variant="small">{j.addressMessage ?? 'The address is not available.'}</AppText>
      )}

      {!finished ? (
        <>
          <SectionTitle hint="The customer sees each update.">Your progress</SectionTitle>
          {!j.onWayAt && !j.arrivedAt ? (
            <Card animate={false}>
              <ChoiceChips label="Arriving in about (minutes)" options={ETA_OPTIONS.map((v) => ({ value: v, label: `${v} min` }))} value={eta} onChange={setEta} />
              <Button label="I’m on my way" icon="car" onPress={() => void step('on_way')} loading={busy === 'on_way'} />
            </Card>
          ) : null}
          {!j.arrivedAt ? (
            <Button label="I’ve arrived" kind={j.onWayAt ? 'primary' : 'secondary'} icon="location" onPress={() => void step('arrived')} loading={busy === 'arrived'} />
          ) : (
            <Card tone="verified" animate={false}>
              <AppText variant="bodyBold">✓ You’ve arrived</AppText>
              <AppText variant="small">Tell the customer your job code ({j.code}) so they know it’s you.</AppText>
            </Card>
          )}
        </>
      ) : null}

      <TradeTriage job={j} onChanged={q.reload} />

      {isOwner && j.status !== 'video_fix_pending' && !(j.status === 'closed' && j.triageOutcome === 'fixed_on_call') ? (
        <TradeQuotes jobId={j.id} jobStatus={j.status} triageDone={j.triageOutcome === 'visit_needed' || j.triageOutcome === 'emergency'} onChanged={q.reload} />
      ) : (
        <AppText variant="small" style={{ marginTop: 12 }}>
          Your business owner sends quotes for this job.
        </AppText>
      )}

      {j.status !== 'settled_by_dispute_rule' && j.status !== 'cancelled' && j.status !== 'video_fix_pending' && j.triageOutcome !== 'fixed_on_call' ? (
        <TradeEvidence job={j} onChanged={q.reload} />
      ) : null}
    </Screen>
  );
}
