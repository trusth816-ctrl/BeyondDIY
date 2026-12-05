import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceChips, SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Checkbox, Chip, TextField } from '@/components/ui';
import { cancelIssue, decideIssue, loadIssueDetail, uploadIssuePhotos, whenText, type IssueDetail } from '@/features/issues/api';
import { EmergencyCard } from '@/features/issues/emergency-card';
import { DispatchCard } from '@/features/jobs/dispatch-card';
import { QuotesSection } from '@/features/money/quotes-section';
import { JobDone } from '@/features/evidence/job-done';
import { agreeVideoFix, loadVideoFixFee } from '@/features/video/api';
import { formatPence } from '@/lib/money';
import { CustomerVideo } from '@/features/video/customer-video';
import { pickPhotos } from '@/features/issues/pick-photos';
import { PhotoStrip } from '@/features/issues/photo-strip';
import { CATEGORY_LABELS, MAIN_CATEGORIES, MAX_PHOTOS, MORE_CATEGORIES, timeline, type CategoryCode, type StepState } from '@/features/issues/triage';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';
import { Alert } from '@/lib/alert';

const OPEN_JOB = (s: string | undefined) => !s || !['closed', 'settled_by_dispute_rule', 'cancelled'].includes(s);
const LANDLORD_SIDE = ['owner', 'manager', 'team_member', 'homeowner'];

function statusChip(i: IssueDetail) {
  if (i.isEmergency) return <Chip label="Emergency" tone="emergency" />;
  if (i.status === 'awaiting_approval') return <Chip label="Needs approval" tone="attention" />;
  if (i.status === 'declined') return <Chip label="Declined" tone="grey" />;
  if (i.status === 'cancelled') return <Chip label="Cancelled" tone="grey" />;
  if (i.job?.status === 'closed') return <Chip label="Done" tone="verified" />;
  if (i.isUrgent) return <Chip label="Urgent" tone="attention" />;
  return <Chip label="In progress" />;
}

const DOT: Record<StepState, { bg: string; border: string }> = {
  done: { bg: colors.teal, border: colors.teal },
  now: { bg: colors.white, border: colors.teal },
  next: { bg: colors.white, border: colors.inputBorder },
  stopped: { bg: colors.muted, border: colors.muted },
};

/** One report: details, photos, progress, and what you can do next. */
export default function IssuePage() {
  const { id, sent, photosFailed } = useLocalSearchParams<{ id: string; sent?: string; photosFailed?: string }>();
  const { session, profile } = useAuth();
  const q = useQuery(() => loadIssueDetail(id, session?.user.id));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState<CategoryCode | null>(null);
  const [agreeFee, setAgreeFee] = useState(false);
  const videoFee = useQuery(loadVideoFixFee);

  const landlordSide = LANDLORD_SIDE.includes(profile?.account_type ?? '');

  if (q.loading && !q.data) {
    return (
      <Screen title="Report" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Report" back>
        <ErrorState message={q.error ?? 'This report is not available to you.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const i = q.data;
  const canDecide = landlordSide && !i.reportedByMe && i.status === 'awaiting_approval';
  const canCancel = i.status === 'awaiting_approval' && (i.reportedByMe || landlordSide);
  const canAddPhotos = (i.reportedByMe || landlordSide) && (i.status === 'awaiting_approval' || i.status === 'approved') && OPEN_JOB(i.job?.status) && i.photos.length < MAX_PHOTOS;
  const needsCategory = i.categoryCode === 'not_sure';
  const steps = timeline({
    status: i.status,
    isEmergency: i.isEmergency,
    jobStatus: i.job?.status ?? null,
    reportedAt: whenText(i.createdAt),
    declineReason: i.declineReason,
    byLandlordSide: landlordSide,
    triageOutcome: i.job?.triageOutcome ?? null,
  });
  const isOwner = profile?.account_type === 'owner' || profile?.account_type === 'homeowner';

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
      q.reload();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  function approve() {
    if (needsCategory && !category) return setError('Choose the type of work so the right tradesperson is sent.');
    void act('approve', async () => {
      await decideIssue(i.id, true, needsCategory ? category : null, null);
      if (isOwner && agreeFee) await agreeVideoFix(i.id);
    });
  }

  function decline() {
    if (reason.length > 500) return setError('Keep the reason under 500 characters.');
    void act('decline', async () => {
      await decideIssue(i.id, false, null, reason.trim() || null);
      setDeclining(false);
    });
  }

  function confirmCancel() {
    Alert.alert('Cancel this report?', 'It will be closed and nobody will be sent.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel report', style: 'destructive', onPress: () => void act('cancel', () => cancelIssue(i.id)) },
    ]);
  }

  async function addPhotos() {
    const picked = await pickPhotos(MAX_PHOTOS - i.photos.length);
    if (!picked.length) return;
    await act('photos', async () => {
      const failed = await uploadIssuePhotos(i.id, picked);
      if (failed) throw new Error(failed === picked.length ? 'The photos did not upload.' : 'Some photos did not upload.');
    });
  }

  return (
    <Screen
      title={i.categoryLabel}
      subtitle={[i.reporterName ? `Reported by ${i.reportedByMe ? 'you' : i.reporterName}` : null, i.address, i.roomName].filter(Boolean).join(' · ')}
      back
      refreshing={q.loading}
      onRefresh={q.reload}>
      {sent === '1' ? (
        <Banner tone="verified" text={landlordSide ? '✓ Sent. We’re finding a verified tradesperson.' : '✓ Sent to your landlord.'} />
      ) : null}
      {photosFailed && photosFailed !== '0' ? <Banner tone="attention" text={`${photosFailed} photo(s) didn’t upload. You can add them again below.`} /> : null}
      {error ? <Banner text={error} /> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
        {statusChip(i)}
        {i.job ? <Chip label={`Job ${i.job.code}`} tone="grey" /> : null}
      </View>

      {i.isEmergency && OPEN_JOB(i.job?.status) ? <EmergencyCard kind={i.emergencyKind} /> : null}

      <Card animate={false}>
        <AppText selectable>{i.description}</AppText>
        {i.photos.length || canAddPhotos ? (
          <PhotoStrip items={i.photos.map((p) => ({ key: p.id, uri: p.url }))} onAdd={canAddPhotos ? () => void addPhotos() : undefined} max={MAX_PHOTOS} busy={busy === 'photos'} />
        ) : null}
      </Card>

      {canDecide ? (
        <>
          <SectionTitle hint="Nobody is sent until you approve.">Approve the job</SectionTitle>
          {needsCategory ? (
            <ChoiceChips
              label="Type of work (the tenant wasn’t sure)"
              options={[...MAIN_CATEGORIES, ...MORE_CATEGORIES].filter((c) => c !== 'not_sure').map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
              value={category}
              onChange={setCategory}
            />
          ) : null}
          <Card tone="tint" animate={false}>
            <AppText variant="bodyBold">What happens next</AppText>
            <AppText>1. The nearest verified tradesperson is alerted.</AppText>
            <AppText>2. You accept or decline every price.</AppText>
            <AppText>3. Your money is held until the job is done.</AppText>
          </Card>
          {declining ? (
            <Card tone="outline" animate={false}>
              <TextField
                label="Reason (optional)"
                value={reason}
                onChangeText={setReason}
                maxLength={500}
                multiline
                hint="Your tenant will see this. Be clear and polite."
              />
              <Button label="Decline report" kind="secondary" onPress={decline} loading={busy === 'decline'} />
              <Button label="Back" kind="secondary" onPress={() => setDeclining(false)} />
            </Card>
          ) : (
            <>
              {isOwner ? (
                <Checkbox
                  checked={agreeFee}
                  onChange={setAgreeFee}
                  label={`If it can be fixed on the video call, I agree to pay ${formatPence(videoFee.data ?? 2500)} plus commission, only once the fix is confirmed.`}
                />
              ) : null}
              <Button label="Approve and find a tradesperson" icon="checkmark" onPress={approve} loading={busy === 'approve'} />
              <Button label="Decline" kind="secondary" onPress={() => setDeclining(true)} />
            </>
          )}
        </>
      ) : null}

      <CustomerVideo issue={i} landlordSide={landlordSide} isOwner={isOwner} onChanged={q.reload} />

      {i.job?.safetyFlag ? (
        <Banner
          tone="attention"
          text="Safety check: a report about this tradesperson is being looked at. They’re paused from new jobs. Only let in the person shown on the job, and ask for the job code."
        />
      ) : null}
      {i.job ? (
        <>
          <SectionTitle>{['dispatching', 'no_tradesperson', 'needs_category'].includes(i.job.status) ? 'Finding a tradesperson' : 'Who’s coming'}</SectionTitle>
          <DispatchCard jobId={i.job.id} jobStatus={i.job.status} landlordSide={landlordSide} onChanged={q.reload} />
          {!['dispatching', 'no_tradesperson', 'needs_category'].includes(i.job.status) ? (
            <AppText variant="small">When they arrive, ask them for job code {i.job.code}. Only let in someone who knows it.</AppText>
          ) : null}
          {!['dispatching', 'no_tradesperson', 'needs_category'].includes(i.job.status) && i.status !== 'cancelled' ? (
            <Button
              label="Not the person shown, or feel unsafe? Report it"
              kind="secondary"
              icon="shield-outline"
              onPress={() => router.push({ pathname: '/concern', params: { jobId: i.job!.id } })}
            />
          ) : null}
        </>
      ) : null}

      {i.job?.status === 'closed' ? <JobDone jobId={i.job.id} landlordSide={landlordSide} fixedOnCall={i.job.triageOutcome === 'fixed_on_call'} /> : null}

      {i.job && landlordSide ? (
        <QuotesSection
          jobId={i.job.id}
          jobStatus={i.job.status}
          canApprove={profile?.account_type === 'owner' || profile?.account_type === 'homeowner'}
          onChanged={q.reload}
        />
      ) : null}

      <SectionTitle>Progress</SectionTitle>
      <View accessibilityRole="list">
        {steps.map((s, idx) => (
          <View key={s.title} style={styles.step} accessibilityLabel={`${s.title}. ${s.state === 'done' ? 'Done' : s.state === 'now' ? 'Now' : s.state === 'stopped' ? 'Stopped' : 'Next'}. ${s.detail ?? ''}`}>
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: DOT[s.state].bg, borderColor: DOT[s.state].border }]} />
              {idx < steps.length - 1 ? <View style={styles.line} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 14 }}>
              <AppText variant="bodyBold" style={s.state === 'next' ? { color: colors.muted } : undefined}>
                {s.title}
              </AppText>
              {s.detail ? <AppText variant="small">{s.detail}</AppText> : null}
            </View>
          </View>
        ))}
      </View>

      {canCancel ? <Button label="Cancel report" kind="secondary" icon="close-circle-outline" onPress={confirmCancel} loading={busy === 'cancel'} /> : null}
      {/* At the bottom only when the "Not the person shown?" button above isn't showing. */}
      {i.status !== 'cancelled' && (!i.job || ['dispatching', 'no_tradesperson', 'needs_category'].includes(i.job.status)) && (!landlordSide || i.job) ? (
        <Button
          label="Report a concern"
          kind="secondary"
          icon="shield-outline"
          onPress={() => router.push(i.job ? { pathname: '/concern', params: { jobId: i.job.id } } : '/concern')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12 },
  rail: { width: 16, alignItems: 'center' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginTop: 4 },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginTop: 2 },
});
