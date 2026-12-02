import { useState } from 'react';
import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { SectionTitle } from '@/components/form';
import { ErrorState } from '@/components/screen';
import { AppText, Banner, Button, Card, LinkText, TextField } from '@/components/ui';
import { pickPhotos } from '@/features/issues/pick-photos';
import { PhotoStrip } from '@/features/issues/photo-strip';
import type { TradeJob } from '@/features/jobs/api';
import { chooseFile } from '@/features/property/pick-file';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

import { closeJob, EVIDENCE_LABELS, evidenceChecklist, GAS_SAFE_ID, loadEvidence, myReviewsForJob, uploadEvidence, type EvidenceKind } from './api';
import { ReviewForm } from './review-form';
import { Alert } from '@/lib/alert';

const OPEN = ['accepted', 'service_fee_quoted', 'service_fee_held', 'parts_quoted', 'parts_accepted'];
const CAN_CLOSE = ['service_fee_held', 'parts_accepted'];

/** Evidence, closing the job, and (after closing) rating the landlord and tenant. */
export function TradeEvidence({ job, onChanged }: { job: TradeJob; onChanged: () => void }) {
  const { profile } = useAuth();
  const isOwner = profile?.account_type === 'tradesperson';
  const q = useQuery(async () => {
    const [evidence, reviews] = await Promise.all([loadEvidence(job.id), profile ? myReviewsForJob(job.id, profile.id) : Promise.resolve([])]);
    return { evidence, reviews };
  });
  const [batch, setBatch] = useState('');
  const [gasId, setGasId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!q.data) return null;
  const { evidence, reviews } = q.data;
  const open = OPEN.includes(job.status);
  const checklist = evidenceChecklist(evidence, job.strictEvidence);
  const ready = checklist.every((c) => c.done) && (job.requiredTrade !== 'gas' || GAS_SAFE_ID.test(gasId.trim()));

  async function add(kind: EvidenceKind) {
    if (kind === 'part_photo' && !batch.trim()) return setError('Type the batch number shown on the part first.');
    setError(null);
    const files = kind === 'supplier_invoice' || kind === 'certificate' || kind === 'other' ? [await chooseFile()].filter((f) => f !== null) : await pickPhotos(kind === 'part_photo' ? 1 : 3);
    if (!files.length) return;
    setBusy(kind);
    try {
      for (const f of files) await uploadEvidence(job.issueId, job.id, kind, f, kind === 'part_photo' ? batch : null);
      if (kind === 'part_photo') setBatch('');
      q.reload();
      onChanged();
    } catch (e) {
      setError(friendlyError(e, 'The upload didn’t work. Check your connection and try again.'));
    } finally {
      setBusy(null);
    }
  }

  function confirmClose() {
    Alert.alert('Close the job?', 'This releases the payout. You can’t add evidence after closing.', [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'Close job',
        onPress: () => {
          setBusy('close');
          setError(null);
          closeJob(job.id, job.requiredTrade === 'gas' ? gasId : null)
            .then(() => {
              q.reload();
              onChanged();
            })
            .catch((e: unknown) => setError(friendlyError(e, 'The job couldn’t be closed. Check the list above.')))
            .finally(() => setBusy(null));
        },
      },
    ]);
  }

  const reviewed = (s: string) => reviews.find((r) => r.subject === s)?.rating ?? null;
  const buttonKinds: EvidenceKind[] = job.strictEvidence
    ? ['before_photo', 'after_photo', 'part_photo', 'supplier_invoice', 'certificate', 'other']
    : ['before_photo', 'after_photo', 'supplier_invoice', 'other'];

  return (
    <>
      <SectionTitle hint={open ? 'No evidence, no compliance record and no payout.' : undefined}>{open ? 'Close the job' : 'Evidence on file'}</SectionTitle>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        {checklist.map((c) => (
          <AppText key={c.kind} style={{ color: c.done ? colors.verified : colors.ink }} accessibilityLabel={`${c.label}: ${c.done ? 'done' : 'still needed'}`}>
            {c.done ? '✓' : '○'} {c.label}
          </AppText>
        ))}
        {job.requiredTrade === 'gas' && open ? <AppText>{GAS_SAFE_ID.test(gasId.trim()) ? '✓' : '○'} Gas Safe ID number</AppText> : null}
        {evidence.length ? (
          <>
            <PhotoStrip items={evidence.filter((e) => !e.isPdf).map((e) => ({ key: e.id, uri: e.url }))} max={40} />
            {evidence
              .filter((e) => e.isPdf)
              .map((e) => (
                <LinkText key={e.id} label={`Open ${EVIDENCE_LABELS[e.kind].toLowerCase()} (PDF)`} onPress={() => (e.url ? void WebBrowser.openBrowserAsync(e.url) : undefined)} />
              ))}
          </>
        ) : null}
      </Card>

      {open ? (
        <>
          {job.strictEvidence ? (
            <TextField label="Batch number on the part" value={batch} onChangeText={setBatch} maxLength={60} hint="Needed before adding a part photo." />
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {buttonKinds.map((k) => (
              <View key={k} style={{ minWidth: '47%', flexGrow: 1 }}>
                <Button label={`+ ${EVIDENCE_LABELS[k]}`} kind="secondary" onPress={() => void add(k)} loading={busy === k} disabled={busy !== null} />
              </View>
            ))}
          </View>
          {job.requiredTrade === 'gas' ? (
            <TextField label="Engineer’s Gas Safe ID number" value={gasId} onChangeText={(v) => setGasId(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={7} hint="6 or 7 digits, from the engineer’s Gas Safe ID card." />
          ) : null}
          {CAN_CLOSE.includes(job.status) ? (
            <Button label="Close job and release payout" icon="checkmark-done" onPress={confirmClose} disabled={!ready || busy !== null} loading={busy === 'close'} />
          ) : (
            <AppText variant="small">You can close the job once the landlord has paid your service fee.</AppText>
          )}
        </>
      ) : null}

      {job.status === 'closed' && isOwner ? (
        <>
          <SectionTitle hint="Reviews about landlords are public. Reviews about tenants are only seen by verified tradespeople and the tenant. Keep them factual.">Rate the people</SectionTitle>
          <ReviewForm jobId={job.id} subject="landlord" title="The landlord" hint="Communication, clear instructions, quick approvals." already={reviewed('landlord')} onDone={q.reload} />
          {job.hasTenant ? (
            <ReviewForm jobId={job.id} subject="tenant" title="The tenant" hint="Access to the property, respectful, safe to work." already={reviewed('tenant')} onDone={q.reload} />
          ) : null}
        </>
      ) : null}
    </>
  );
}
