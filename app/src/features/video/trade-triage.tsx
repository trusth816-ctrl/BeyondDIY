import { useState } from 'react';
import { Alert } from 'react-native';

import { SectionTitle } from '@/components/form';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import type { TradeJob } from '@/features/jobs/api';
import { friendlyError } from '@/lib/errors';
import { formatPence } from '@/lib/money';

import { openVideoCall, recordTriage, type TriageOutcome } from './api';

const OPEN = ['accepted', 'service_fee_quoted', 'service_fee_held', 'parts_quoted', 'parts_accepted', 'video_fix_pending'];

/** The video call before any quote, and its outcome. For the tradesperson (or worker) on the job. */
export function TradeTriage({ job, onChanged }: { job: TradeJob; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!OPEN.includes(job.status)) return null;

  function call() {
    setError(null);
    openVideoCall(job.id);
  }

  function choose(outcome: TriageOutcome, title: string, message: string) {
    Alert.alert(title, message, [
      { text: 'Go back', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: () => {
          setBusy(outcome);
          setError(null);
          recordTriage(job.id, outcome, note)
            .then(onChanged)
            .catch((e: unknown) => setError(friendlyError(e, 'That didn’t save. Please try again.')))
            .finally(() => setBusy(null));
        },
      },
    ]);
  }

  // After the outcome: just a way back into the call if needed.
  if (job.triageOutcome) {
    return (
      <>
        {job.status === 'video_fix_pending' ? (
          <Card tone="tint" animate={false}>
            <AppText variant="bodyBold">Fixed on the video call: waiting for the customer to confirm</AppText>
            <AppText variant="small">
              You receive {job.videoFixFee !== null ? formatPence(job.videoFixFee) : 'the agreed fee'} once they confirm it’s fixed. If it isn’t, you’ll be asked to quote for a visit.
            </AppText>
          </Card>
        ) : null}
        <Button label="Video call" kind="secondary" icon="videocam-outline" onPress={call} />
        {error ? <Banner text={error} /> : null}
      </>
    );
  }

  const busyAny = busy !== null;
  return (
    <>
      <SectionTitle hint="Check the problem on a video call before any visit or price. The person who reported it joins.">Video call first</SectionTitle>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <Button label={job.videoStarted ? 'Rejoin video call' : 'Start video call'} icon="videocam" onPress={call} disabled={busyAny} />
        <AppText variant="small">Private to this job and never recorded. It opens inside the app.</AppText>
      </Card>

      {job.videoStarted ? (
        <Card animate={false}>
          <AppText variant="bodyBold">After the call, what happened?</AppText>
          <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} multiline hint="The customer sees this." />
          <Button
            label="Visit needed: send a quote"
            icon="construct"
            disabled={busyAny}
            loading={busy === 'visit_needed'}
            onPress={() => choose('visit_needed', 'Visit needed?', 'You can then send your service fee quote for an inspection visit.')}
          />
          <Button
            label={job.videoFixAgreed && job.videoFixFee !== null ? `Fixed on the call (${formatPence(job.videoFixFee)})` : 'Fixed on the call (not agreed by the owner)'}
            kind="secondary"
            icon="checkmark-circle-outline"
            disabled={busyAny || !job.videoFixAgreed}
            loading={busy === 'fixed_on_call'}
            onPress={() =>
              choose(
                'fixed_on_call',
                'Fixed on the call?',
                `The customer will be asked to confirm it’s fixed. Once they do, you receive ${job.videoFixFee !== null ? formatPence(job.videoFixFee) : 'the agreed fee'}.`,
              )
            }
          />
          {!job.videoFixAgreed ? <AppText variant="small">The owner hasn’t agreed the video-fix fee for this job, so choose “Visit needed” instead.</AppText> : null}
          <Button
            label="Not my trade"
            kind="secondary"
            icon="swap-horizontal"
            disabled={busyAny}
            loading={busy === 'not_my_trade'}
            onPress={() => choose('not_my_trade', 'Not your trade?', 'The job goes back and the next closest suitable tradesperson is asked. You won’t see it any more.')}
          />
          <Button
            label="It’s an emergency"
            kind="danger"
            icon="warning"
            disabled={busyAny}
            loading={busy === 'emergency'}
            onPress={() => choose('emergency', 'Mark as an emergency?', 'The customer sees the emergency safety steps. You can then quote for an urgent visit.')}
          />
        </Card>
      ) : (
        <AppText variant="small">Once you’ve started the call, you can record what happened.</AppText>
      )}
    </>
  );
}
