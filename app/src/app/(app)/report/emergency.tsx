import { router, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/screen';
import { AppText, Button, Card } from '@/components/ui';
import { loadIssueDetail } from '@/features/issues/api';
import { EmergencyCard } from '@/features/issues/emergency-card';
import { DispatchCard } from '@/features/jobs/dispatch-card';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';

const TRADE_NAME: Record<string, string> = {
  gas: 'Gas Safe registered engineer',
  electrical: 'electrician',
  plumbing: 'plumber',
};

/** Shown straight after an emergency is reported. Safety steps come first. */
export default function EmergencyScreen() {
  const { issueId, kind } = useLocalSearchParams<{ issueId: string; kind?: string }>();
  const { session, profile } = useAuth();
  const landlordSide = ['owner', 'manager', 'team_member', 'homeowner'].includes(profile?.account_type ?? '');
  const q = useQuery(() => loadIssueDetail(issueId, session?.user.id));
  const job = q.data?.job ?? null;
  const trade = q.data ? (TRADE_NAME[q.data.categoryCode] ?? 'tradesperson') : 'tradesperson';

  let status = 'Checking who we can send…';
  if (q.error) status = 'Your emergency was sent. We couldn’t load the latest status. Pull down to try again.';
  else if (job?.status === 'dispatching') status = `We’re alerting the nearest verified ${trade} now.`;
  else if (job?.status === 'no_tradesperson') status = `No verified ${trade} is free right now. We’ll keep trying, and your report is with the property owner.`;
  else if (job && job.status !== 'needs_category') status = `A verified ${trade} has accepted the job.`;
  else if (job?.status === 'needs_category') status = 'Your report is with the property owner, who will choose the right tradesperson.';

  return (
    <Screen title="Possible emergency" subtitle="Your report has been sent" refreshing={q.loading} onRefresh={q.reload}>
      <EmergencyCard kind={kind || q.data?.emergencyKind || null} />
      {job ? (
        <DispatchCard jobId={job.id} jobStatus={job.status} landlordSide={landlordSide} onChanged={q.reload} />
      ) : (
        <Card tone="outline" animate={false}>
          <AppText variant="bodyBold" accessibilityRole="alert">
            {status}
          </AppText>
        </Card>
      )}
      {job ? <AppText variant="small">Job code {job.code}. Only let in someone who can tell you this code.</AppText> : null}
      <AppText variant="small">Your safety comes first. Don’t stay in the property to wait for a tradesperson if it isn’t safe.</AppText>
      <Button label="See the report" kind="secondary" onPress={() => router.replace({ pathname: '/issue/[id]', params: { id: issueId } })} />
    </Screen>
  );
}
