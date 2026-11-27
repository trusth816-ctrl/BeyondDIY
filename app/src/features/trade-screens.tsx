import { View } from 'react-native';

import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Card, Chip } from '@/components/ui';
import { formatDate, loadJobOffers, loadMyJobs, loadVerification } from '@/features/data';
import { ListStates } from '@/features/lists';
import { PendingInvites } from '@/features/pending-invites';
import { AccountButton } from '@/features/shared-screens';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@/hooks/use-query';

const JOB_STATUS: Record<string, string> = {
  accepted: 'Accepted',
  service_fee_quoted: 'Quote sent',
  service_fee_held: 'Fee held',
  parts_quoted: 'Parts quoted',
  parts_accepted: 'Parts approved',
  closed: 'Done',
  settled_by_dispute_rule: 'Settled',
  cancelled: 'Cancelled',
};

/** Jobs tab for tradespeople (offers + my jobs) and workers (my jobs only). */
export function JobsScreen({ showOffers }: { showOffers: boolean }) {
  const offers = useQuery(showOffers ? loadJobOffers : async () => []);
  const jobs = useQuery(loadMyJobs);
  return (
    <Screen
      title="Jobs"
      headerRight={<AccountButton />}
      refreshing={offers.loading || jobs.loading}
      onRefresh={() => {
        offers.reload();
        jobs.reload();
      }}>
      {!showOffers ? <PendingInvites onChanged={jobs.reload} /> : null}
      {showOffers ? (
        <>
          <AppText variant="h2" accessibilityRole="header">
            New requests
          </AppText>
          <ListStates q={offers} empty={{ title: 'No requests right now', message: 'When you are the closest available verified tradesperson, a request appears here for 15 seconds.', icon: 'notifications-outline' }}>
            {(rows) =>
              rows.map((o) => (
                <Card key={o.offer_id} tone={o.is_emergency ? 'emergency' : 'plain'}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <AppText variant="bodyBold">{o.category}</AppText>
                    {o.is_emergency ? <Chip label="Emergency" tone="emergency" /> : <Chip label={`${o.distance_km} km`} />}
                  </View>
                  <AppText numberOfLines={2}>{o.description}</AppText>
                  <AppText variant="small">
                    {o.area} · {o.job_code} · address shown after you accept (Part 6)
                  </AppText>
                </Card>
              ))
            }
          </ListStates>
        </>
      ) : null}
      <AppText variant="h2" accessibilityRole="header">
        My jobs
      </AppText>
      <ListStates q={jobs} empty={{ title: 'No jobs yet', message: 'Jobs you accept appear here.', icon: 'briefcase-outline' }}>
        {(rows) =>
          rows.map((j) => (
            <Card key={j.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText variant="bodyBold">{j.category}</AppText>
                <Chip label={JOB_STATUS[j.status] ?? j.status} tone={j.status === 'closed' ? 'verified' : 'teal'} />
              </View>
              <AppText variant="small">
                {j.job_code} · {formatDate(j.created_at)}
              </AppText>
            </Card>
          ))
        }
      </ListStates>
    </Screen>
  );
}

const CRED_LABEL: Record<string, string> = {
  gas_safe: 'Gas Safe (legally required for gas)',
  f_gas: 'F-gas (legally required for heat pumps and air con)',
  niceic: 'NICEIC (Beyond DIY standard)',
  napit: 'NAPIT (Beyond DIY standard)',
  oftec: 'OFTEC (Beyond DIY standard)',
  watersafe: 'WaterSafe (optional badge)',
  nfrc: 'NFRC (optional badge)',
  public_liability_insurance: 'Public liability insurance',
};

/** Verification tab. Green is used ONLY for verified items. */
export function VerifyScreen() {
  const { profile } = useAuth();
  const q = useQuery(() => loadVerification(profile?.id ?? ''));
  const status = q.data?.status;
  return (
    <Screen title="Get verified" subtitle="Nobody attends jobs until everything is verified and in date" refreshing={q.loading} onRefresh={q.reload}>
      {q.loading && !q.data ? <LoadingState /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data ? (
        <>
          <Card tone={status === 'verified' ? 'verified' : 'attention'} animate={false}>
            <AppText variant="bodyBold">{status === 'verified' ? '✓ Your account is verified' : 'Verification in progress'}</AppText>
            <AppText variant="small">
              {status === 'verified'
                ? 'You can receive and attend jobs.'
                : 'Upload your ID, right to work, insurance and trade registration (screens arrive in Part 9). We review them, you cannot verify yourself.'}
            </AppText>
          </Card>
          {q.data.businessName ? <AppText variant="h2">{q.data.businessName}</AppText> : null}
          {q.data.credentials.length === 0 ? (
            <EmptyState icon="document-text-outline" title="No documents yet" message="Your credentials will appear here once uploaded." />
          ) : (
            q.data.credentials.map((c) => (
              <Card key={c.kind} animate={false}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <AppText style={{ flex: 1 }}>{CRED_LABEL[c.kind] ?? c.kind}</AppText>
                  <Chip label={c.status === 'verified' ? 'Verified' : 'In review'} tone={c.status === 'verified' ? 'verified' : 'attention'} />
                </View>
                {c.expires_on ? <AppText variant="small">Expires {formatDate(c.expires_on)}</AppText> : null}
              </Card>
            ))
          )}
        </>
      ) : null}
    </Screen>
  );
}
