import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { SectionTitle } from '@/components/form';
import { AppText, Banner, Button, Card, LinkText } from '@/components/ui';
import type { IssueDetail } from '@/features/issues/api';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { formatPence } from '@/lib/money';

import { agreeVideoFix, askAgain, confirmVideoFix, loadVideoFixFee, openVideoCall } from './api';

const EARLY = ['dispatching', 'no_tradesperson', 'needs_category', 'accepted'];

/**
 * On a report page: join the video call, agree the video-fix fee (owners),
 * confirm a fix made on the call, and ask again after "We couldn't agree".
 */
export function CustomerVideo({ issue, landlordSide, isOwner, onChanged }: { issue: IssueDetail; landlordSide: boolean; isOwner: boolean; onChanged: () => void }) {
  const fee = useQuery(loadVideoFixFee);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = issue.job;
  const canJoin = issue.reportedByMe || landlordSide;
  const feeText = fee.data !== null ? formatPence(fee.data) : '£25.00';

  async function run(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  function confirmFixed(fixed: boolean) {
    if (!job) return;
    Alert.alert(
      fixed ? 'Is it really fixed?' : 'Still not fixed?',
      fixed
        ? isOwner && issue.videoFixFee !== null
          ? `The job closes and the agreed ${formatPence(issue.videoFixFee)} (plus commission) is paid.`
          : 'The job closes.'
        : 'Any video-fix fee is refunded in full, and the tradesperson sends a quote for a visit instead.',
      [
        { text: 'Go back', style: 'cancel' },
        { text: fixed ? 'Yes, it’s fixed' : 'No, still broken', onPress: () => void run('confirm', () => confirmVideoFix(job.id, fixed)) },
      ],
    );
  }

  function ask() {
    Alert.alert(
      landlordSide ? 'Find another tradesperson?' : 'Ask your landlord again?',
      landlordSide
        ? 'A new request goes out straight away. The tradesperson you couldn’t agree with won’t be asked.'
        : 'Your landlord approves the new request before anyone is sent.',
      [
        { text: 'Go back', style: 'cancel' },
        {
          text: landlordSide ? 'Find another' : 'Ask again',
          onPress: () => {
            setBusy('ask');
            setError(null);
            askAgain(issue.id)
              .then((id) => router.replace({ pathname: '/issue/[id]', params: { id, sent: '1' } }))
              .catch((e: unknown) => setError(friendlyError(e, 'That didn’t work. Please try again.')))
              .finally(() => setBusy(null));
          },
        },
      ],
    );
  }

  const showAgree = isOwner && !issue.videoFixAgreed && issue.status === 'approved' && (!job || (EARLY.includes(job.status) && !job.triageOutcome));

  return (
    <>
      {error ? <Banner text={error} /> : null}

      {issue.followUpOf ? <LinkText label="This is a new request for an earlier report. Open the earlier report" onPress={() => router.push({ pathname: '/issue/[id]', params: { id: issue.followUpOf! } })} /> : null}

      {job?.status === 'accepted' && !job.triageOutcome ? (
        <>
          <SectionTitle hint="Before any visit or price, the tradesperson checks the problem with you.">Video call</SectionTitle>
          <Card tone="tint" animate={false}>
            {canJoin ? (
              <>
                <AppText>Join when the tradesperson is ready. It opens inside the app and isn’t recorded.</AppText>
                <Button label="Join video call" icon="videocam" onPress={() => openVideoCall(job.id)} />
              </>
            ) : (
              <AppText>The person who reported it will join the video call with the tradesperson.</AppText>
            )}
          </Card>
        </>
      ) : null}

      {showAgree ? (
        <Card animate={false}>
          <AppText variant="bodyBold">Fixed on the video call?</AppText>
          <AppText variant="small">
            If the tradesperson can fix it on the call, you pay {feeText} plus commission, only once the fix is confirmed. Otherwise there’s no charge for the call.
          </AppText>
          <Button label={`Agree ${feeText} video-fix fee`} kind="secondary" onPress={() => void run('agree', () => agreeVideoFix(issue.id))} loading={busy === 'agree'} />
        </Card>
      ) : null}
      {isOwner && issue.videoFixAgreed && job?.status !== 'closed' && issue.videoFixFee !== null ? (
        <AppText variant="small">✓ You agreed a {formatPence(issue.videoFixFee)} fee if it’s fixed on the video call.</AppText>
      ) : null}

      {job?.status === 'video_fix_pending' && canJoin ? (
        <Card tone="attention" animate={false}>
          <AppText variant="bodyBold">The tradesperson says it’s fixed. Is it?</AppText>
          <Button label="Yes, it’s fixed" icon="checkmark" onPress={() => confirmFixed(true)} loading={busy === 'confirm'} />
          <Button label="No, still broken" kind="secondary" onPress={() => confirmFixed(false)} disabled={busy !== null} />
        </Card>
      ) : null}

      {job?.status === 'settled_by_dispute_rule' ? (
        <Card tone="attention" animate={false}>
          <AppText variant="bodyBold">The problem isn’t fixed yet</AppText>
          {issue.followUpId ? (
            <LinkText label="A new request was made. Open it" onPress={() => router.push({ pathname: '/issue/[id]', params: { id: issue.followUpId! } })} />
          ) : landlordSide ? (
            <Button label="Find another tradesperson" icon="refresh" onPress={ask} loading={busy === 'ask'} />
          ) : issue.reportedByMe ? (
            <Button label="Ask my landlord again" icon="refresh" onPress={ask} loading={busy === 'ask'} />
          ) : (
            <AppText variant="small">The person who reported it, or your landlord, can ask again.</AppText>
          )}
        </Card>
      ) : null}
    </>
  );
}
