import { useState } from 'react';
import { View } from 'react-native';

import { AppText, Banner, Button, Checkbox, Chip } from '@/components/ui';
import type { TenantHome } from '@/features/data';
import { friendlyError } from '@/lib/errors';
import { PRIVACY_NOTICE_VERSION } from '@/lib/validation';
import { colors } from '@/theme/tokens';

import { saveMyPreferences, type MyPreferences } from './api';

export const VISIT_TIMES = ['Weekday mornings', 'Afternoons', 'Evenings', 'Weekends'] as const;
const PETS = ['Dog', 'Cat', 'Other'] as const;

/**
 * The only things a tenant controls: best visit times, pets (only if allowed)
 * and consents. Used when joining (step 2) and later from "My home".
 */
export function PreferencesForm({
  home,
  initial,
  submitLabel,
  onSaved,
}: {
  home: TenantHome;
  initial: MyPreferences | null;
  submitLabel: string;
  onSaved: () => void;
}) {
  const [times, setTimes] = useState<string[]>(initial?.bestVisitTimes ?? []);
  const [pet, setPet] = useState<string>(initial?.hasPets ? (initial.petDetails ?? 'Other') : 'None');
  const [privacy, setPrivacy] = useState(initial?.privacyAccepted ?? false);
  const [photos, setPhotos] = useState(initial?.photoConsent ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // If the landlord no longer allows pets, the tenant's recorded pet is shown so they can remove it.
  const petConflict = !home.petsAllowed && (initial?.hasPets ?? false);

  async function save() {
    setTouched(true);
    if (!privacy) return;
    setBusy(true);
    setError(null);
    try {
      const hasPets = home.petsAllowed && pet !== 'None';
      await saveMyPreferences({
        tenancyId: home.tenancyId,
        times,
        hasPets,
        petDetails: hasPets ? pet : null,
        photoConsent: photos,
        privacyVersion: PRIVACY_NOTICE_VERSION,
      });
      onSaved();
    } catch (e) {
      setError(friendlyError(e, 'We could not save your preferences. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error ? <Banner text={error} /> : null}
      <AppText variant="label" style={{ marginTop: 8, marginBottom: 4 }}>
        Best times for visits
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {VISIT_TIMES.map((t) => (
          <Chip key={t} label={t} selected={times.includes(t)} onPress={() => setTimes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))} />
        ))}
      </View>

      <AppText variant="label" style={{ marginTop: 8, marginBottom: 4 }}>
        Pets
      </AppText>
      {home.petsAllowed ? (
        <>
          <AppText variant="small" style={{ marginBottom: 4 }}>
            Your landlord allows pets here.{home.petsConditions ? ` ${home.petsConditions}` : ''}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {(['None', ...PETS] as string[]).map((p) => (
              <Chip key={p} label={p} selected={pet === p} onPress={() => setPet(p)} />
            ))}
          </View>
        </>
      ) : petConflict ? (
        <Banner tone="attention" text="Your landlord no longer allows pets here. Saving will remove the pet from your details. Talk to your landlord if this is a problem." />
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
      <Button label={submitLabel} onPress={() => void save()} loading={busy} />
      <AppText variant="small" center style={{ marginTop: 8 }}>
        No ID or immigration documents are needed.
      </AppText>
    </>
  );
}
