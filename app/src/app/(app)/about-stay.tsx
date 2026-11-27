import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Checkbox, Chip } from '@/components/ui';
import { formatDate, loadTenantHome } from '@/features/data';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { PRIVACY_NOTICE_VERSION } from '@/lib/validation';
import { useQuery } from '@/hooks/use-query';
import { colors } from '@/theme/tokens';

const VISIT_TIMES = ['Weekday mornings', 'Afternoons', 'Evenings', 'Weekends'] as const;
const PETS = ['None', 'Dog', 'Cat', 'Other'] as const;

/** Tenant join, step 2: the only things a tenant sets are visit times, pets (if allowed) and consents. */
export default function AboutStay() {
  const q = useQuery(loadTenantHome);
  const [times, setTimes] = useState<string[]>([]);
  const [pet, setPet] = useState<(typeof PETS)[number]>('None');
  const [privacy, setPrivacy] = useState(false);
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (q.data === null && !q.loading && !q.error) router.replace('/join-home');
  }, [q.data, q.loading, q.error]);

  if (q.loading && !q.data) {
    return (
      <Screen title="About your stay" subtitle="Step 2 of 2">
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="About your stay" subtitle="Step 2 of 2">
        <ErrorState message={q.error ?? 'We could not find your home.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const home = q.data;

  function toggleTime(t: string) {
    setTimes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  }

  async function save() {
    setTouched(true);
    if (!privacy) return;
    setBusy(true);
    setError(null);
    const hasPets = home.petsAllowed && pet !== 'None';
    const { error: err } = await supabase.from('tenant_preferences').upsert(
      {
        tenancy_id: home.tenancyId,
        best_visit_times: times.length ? times.join(', ') : null,
        has_pets: hasPets,
        pet_details: hasPets ? pet : null,
        consent_contact: photos,
        privacy_notice_version: PRIVACY_NOTICE_VERSION,
        consented_at: new Date().toISOString(),
      },
      { onConflict: 'tenancy_id' },
    );
    setBusy(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    router.replace('/tenant/report');
  }

  return (
    <Screen title="About your stay" subtitle="Step 2 of 2">
      <Banner tone="verified" text={`✓ You’ve joined ${home.address}${home.town ? `, ${home.town}` : ''}`} />
      {error ? <Banner text={error} /> : null}
      <Card tone="tint" animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText variant="bodyBold" style={{ flex: 1 }}>
            {[home.roomName, `starts ${formatDate(home.startDate)}`].filter(Boolean).join(' · ')}
          </AppText>
          <Chip label="Set by your landlord" />
        </View>
        <AppText variant="small">Your landlord manages these details.</AppText>
      </Card>

      <AppText variant="label" style={{ marginTop: 8, marginBottom: 4 }}>
        Best times for visits
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {VISIT_TIMES.map((t) => (
          <Chip key={t} label={t} selected={times.includes(t)} onPress={() => toggleTime(t)} />
        ))}
      </View>

      <AppText variant="label" style={{ marginTop: 8, marginBottom: 4 }}>
        Pets
      </AppText>
      {home.petsAllowed ? (
        <>
          <AppText variant="small" style={{ marginBottom: 4 }}>
            Your landlord allows pets at this property.{home.petsConditions ? ` ${home.petsConditions}` : ''}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {PETS.map((p) => (
              <Chip key={p} label={p} selected={pet === p} onPress={() => setPet(p)} />
            ))}
          </View>
        </>
      ) : (
        <AppText variant="small">Pets are not allowed at this property.</AppText>
      )}

      <View style={{ marginTop: 8 }}>
        <Checkbox checked={privacy} onChange={setPrivacy} label="I accept the privacy notice" />
        <Checkbox checked={photos} onChange={setPhotos} label="Photos of my home may be shared with the tradesperson assigned to a job" />
        {touched && !privacy ? (
          <AppText variant="small" style={{ color: colors.emergency }} accessibilityRole="alert">
            Please accept the privacy notice to continue.
          </AppText>
        ) : null}
      </View>
      <Button label="Join as tenant" onPress={save} loading={busy} />
      <AppText variant="small" center style={{ marginTop: 8 }}>
        No ID or immigration documents are needed.
      </AppText>
    </Screen>
  );
}
