import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { AppText, Card, Chip, LinkText } from '@/components/ui';
import { PhotoStrip } from '@/features/issues/photo-strip';
import { BADGE_LABELS, loadTradesperson } from '@/features/jobs/api';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@/hooks/use-query';
import { colors } from '@/theme/tokens';

import { EVIDENCE_LABELS, loadEvidence, myReviewsForJob } from './api';
import { ReviewForm } from './review-form';

/** On a report page once the job is closed: who did it, evidence on file, and a review. */
export function JobDone({ jobId, landlordSide, fixedOnCall = false }: { jobId: string; landlordSide: boolean; fixedOnCall?: boolean }) {
  const { profile } = useAuth();
  const q = useQuery(async () => {
    const [person, evidence, mine] = await Promise.all([
      loadTradesperson(jobId).catch(() => null),
      landlordSide ? loadEvidence(jobId).catch(() => []) : Promise.resolve([]),
      profile ? myReviewsForJob(jobId, profile.id).catch(() => []) : Promise.resolve([]),
    ]);
    return { person, evidence, mine };
  });
  if (!q.data) return null;
  const { person, evidence, mine } = q.data;
  const first = person?.name.split(' ')[0] ?? 'the tradesperson';
  const canReview = profile?.account_type === 'owner' || profile?.account_type === 'homeowner' || profile?.account_type === 'tenant';
  const kinds = Array.from(new Set(evidence.map((e) => e.kind)));

  return (
    <>
      <SectionTitle>Job done</SectionTitle>
      <Card tone="verified" animate={false}>
        <AppText variant="bodyBold">
          ✓ {fixedOnCall ? 'Fixed on the video call' : 'Done'}
          {person ? ` by ${person.name}` : ''}
        </AppText>
        {person ? (
          <>
            <AppText variant="small">
              {[person.business, person.rating !== null ? `★ ${person.rating.toFixed(1)} (${person.reviewCount})` : null, `${person.jobsDone} jobs`].filter(Boolean).join(' · ')}
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {person.idChecked ? <Chip label="ID checked" tone="verified" /> : null}
              {person.badges.map((b) => (
                <Chip key={b} label={BADGE_LABELS[b] ?? b} tone="verified" />
              ))}
            </View>
            <LinkText label={`See ${first}’s reviews`} onPress={() => router.push({ pathname: '/reviews/job/[jobId]', params: { jobId } })} />
          </>
        ) : null}
      </Card>

      {landlordSide && !fixedOnCall ? (
        <Card animate={false}>
          <AppText variant="bodyBold">Evidence on file</AppText>
          {kinds.length ? (
            kinds.map((k) => (
              <AppText key={k} style={{ color: colors.verified }}>
                ✓ {EVIDENCE_LABELS[k]}
              </AppText>
            ))
          ) : (
            <AppText variant="small">No evidence was added.</AppText>
          )}
          <PhotoStrip items={evidence.filter((e) => !e.isPdf).map((e) => ({ key: e.id, uri: e.url }))} max={40} />
          {evidence
            .filter((e) => e.isPdf)
            .map((e) => (
              <LinkText key={e.id} label={`Open ${EVIDENCE_LABELS[e.kind].toLowerCase()} (PDF)`} onPress={() => (e.url ? void WebBrowser.openBrowserAsync(e.url) : undefined)} />
            ))}
          <AppText variant="small">Added to the property’s repair history.</AppText>
        </Card>
      ) : null}

      {canReview && person ? (
        <>
          <SectionTitle hint={`Your review shows on ${first}’s profile. Only completed, paid jobs can be reviewed.`}>How did it go?</SectionTitle>
          <ReviewForm
            jobId={jobId}
            subject="tradesperson"
            title={`Rate ${first}`}
            hint="Quality, time keeping, tidiness, value for money. Keep it factual."
            already={mine.find((m) => m.subject === 'tradesperson')?.rating ?? null}
            onDone={q.reload}
          />
        </>
      ) : null}
    </>
  );
}
