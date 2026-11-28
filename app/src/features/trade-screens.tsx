import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ChoiceChips, SwitchRow } from '@/components/form';
import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { formatDate, loadJobOffers, loadMyJobs, loadVerification, type JobOfferRow } from '@/features/data';
import { BASE_AREAS, findMyJobByCode, loadMyBusiness, nearestArea, respondToOffer, saveAvailability, type BaseArea } from '@/features/jobs/api';
import { ListStates } from '@/features/lists';
import { PendingInvites } from '@/features/pending-invites';
import { AccountButton } from '@/features/shared-screens';
import { useAuth } from '@/lib/auth';
import { useInterval, useSecondsLeft } from '@/hooks/use-interval';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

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

/** Available switch and base area (an area, never a home address). */
function AvailabilityCard() {
  const { profile } = useAuth();
  const q = useQuery(() => loadMyBusiness(profile?.id ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const biz = q.data;
  if (!biz) return q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null;
  const area = nearestArea(biz.lat, biz.lng);

  async function save(values: { isAvailable?: boolean; area?: BaseArea }) {
    if (!biz) return;
    if (values.isAvailable && !area && !values.area) {
      setError('Choose your base area first, so we can send you nearby jobs.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveAvailability(biz.id, values);
      q.reload();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t save. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card tone={biz.isAvailable ? 'verified' : 'grey'} animate={false}>
      {error ? <Banner text={error} /> : null}
      <SwitchRow
        label={biz.isAvailable ? 'Available for jobs' : 'Not taking jobs'}
        hint={biz.isAvailable ? 'You’ll get requests when you are the closest verified tradesperson.' : 'Switch on to start getting requests.'}
        value={biz.isAvailable}
        onChange={(v) => (busy ? undefined : void save({ isAvailable: v }))}
      />
      <ChoiceChips label="Base area" options={BASE_AREAS.map((a) => ({ value: a.value, label: a.label }))} value={area} onChange={(v) => void save({ area: v })} />
    </Card>
  );
}

function OfferCard({ o, onDone }: { o: JobOfferRow; onDone: (acceptedCode: string | null) => void }) {
  const left = useSecondsLeft(o.expires_at);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mins = Math.max(5, Math.ceil((Number(o.distance_km) / 30) * 60) + 5);
  const expired = left === 0;

  async function answer(accept: boolean) {
    setBusy(accept ? 'accept' : 'decline');
    setError(null);
    try {
      await respondToOffer(o.offer_id, accept);
      onDone(accept ? o.job_code : null);
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. The offer may have expired.'));
      setBusy(null);
    }
  }

  return (
    <Card tone={o.is_emergency ? 'emergency' : 'tint'} animate={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <AppText variant="small">New job request</AppText>
          <AppText variant="bodyBold">{o.category}</AppText>
        </View>
        <View style={{ alignItems: 'center' }} accessibilityLabel={expired ? 'Expired' : `${left} seconds to respond`}>
          <AppText variant="h1" style={{ color: o.is_emergency ? colors.emergency : colors.teal }}>
            {left}
          </AppText>
          <AppText variant="small">seconds</AppText>
        </View>
      </View>
      {o.is_emergency ? <Chip label="Emergency" tone="emergency" /> : null}
      <AppText numberOfLines={3}>{o.description}</AppText>
      <AppText variant="small">
        {o.area} · {o.distance_km} km · about {mins} min drive
      </AppText>
      <AppText variant="small">Address shown after you accept.</AppText>
      {error ? <Banner text={error} /> : null}
      {expired ? (
        <AppText variant="bodyBold">This request has timed out and gone to the next person.</AppText>
      ) : (
        <>
          <Button label="Accept job" icon="checkmark" onPress={() => void answer(true)} loading={busy === 'accept'} disabled={busy !== null} />
          <Button label="Decline" kind="secondary" onPress={() => void answer(false)} loading={busy === 'decline'} disabled={busy !== null} />
        </>
      )}
    </Card>
  );
}

/** Jobs tab for tradespeople (availability, live requests, my jobs) and workers (my jobs only). */
export function JobsScreen({ showOffers }: { showOffers: boolean }) {
  const offers = useQuery(showOffers ? loadJobOffers : async () => []);
  const jobs = useQuery(loadMyJobs);
  // Check for new requests every 5 seconds while this tab is open.
  useInterval(offers.reload, 5000, showOffers);

  async function onOfferDone(code: string | null) {
    offers.reload();
    jobs.reload();
    if (code) {
      const id = await findMyJobByCode(code).catch(() => null);
      if (id) router.push({ pathname: '/job/[id]', params: { id } });
    }
  }

  return (
    <Screen
      title="Jobs"
      headerRight={<AccountButton />}
      refreshing={jobs.loading}
      onRefresh={() => {
        offers.reload();
        jobs.reload();
      }}>
      {!showOffers ? <PendingInvites onChanged={jobs.reload} /> : null}
      {showOffers ? (
        <>
          <AvailabilityCard />
          <AppText variant="h2" accessibilityRole="header">
            New requests
          </AppText>
          {offers.data && offers.data.length > 0 ? (
            offers.data.map((o) => <OfferCard key={o.offer_id} o={o} onDone={(c) => void onOfferDone(c)} />)
          ) : offers.error ? (
            <ErrorState message={offers.error} onRetry={offers.reload} />
          ) : (
            <EmptyState icon="notifications-outline" title="No requests right now" message="When you are the closest available verified tradesperson, a request appears here. Keep this screen open to see it." />
          )}
        </>
      ) : null}
      <AppText variant="h2" accessibilityRole="header">
        My jobs
      </AppText>
      <ListStates q={jobs} empty={{ title: 'No jobs yet', message: 'Jobs you accept appear here.', icon: 'briefcase-outline' }}>
        {(rows) =>
          rows.map((j) => (
            <Pressable
              key={j.id}
              onPress={() => router.push({ pathname: '/job/[id]', params: { id: j.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${j.category}, ${JOB_STATUS[j.status] ?? j.status}. Open job`}>
              <Card animate={false}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText variant="bodyBold">{j.category}</AppText>
                  <Chip label={JOB_STATUS[j.status] ?? j.status} tone={j.status === 'closed' ? 'verified' : 'teal'} />
                </View>
                <AppText variant="small">
                  {j.job_code} · {formatDate(j.created_at)}
                </AppText>
              </Card>
            </Pressable>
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
