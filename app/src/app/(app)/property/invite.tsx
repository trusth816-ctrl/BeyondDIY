import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ChoiceChips, DateField, NumberField, SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { loadPropertyBundle } from '@/features/property/api';
import { createInvite, createTenancy, endTenancy, loadTenancies, saveSafeNotes } from '@/features/tenancy/api';
import { InviteCodeCard } from '@/features/tenancy/invite-code-card';
import { useQuery } from '@/hooks/use-query';
import { isoToUk, ukToIso } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

const WHOLE = '__whole__';

/** Invite a tenant: the landlord sets the room, start date and private safe-access notes. */
export default function InviteTenant() {
  const { propertyId } = useLocalSearchParams<{ propertyId: string }>();
  const q = useQuery(async () => {
    const [bundle, tenancies] = await Promise.all([loadPropertyBundle(propertyId), loadTenancies(propertyId)]);
    return { bundle, tenancies };
  });

  const [room, setRoom] = useState<string | null>(null);
  const [household, setHousehold] = useState('');
  const [occupants, setOccupants] = useState('1');
  const [start, setStart] = useState(isoToUk(new Date().toISOString().slice(0, 10)));
  const [end, setEnd] = useState('');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ code: string; expiresAt: string } | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Invite a tenant" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data?.bundle) {
    return (
      <Screen title="Invite a tenant" back>
        <ErrorState message={q.error ?? 'This property is not available to you.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }

  const { bundle, tenancies } = q.data;
  const p = bundle.property;
  const address = p.nickname ?? p.address_line1;
  const byRoom = p.letting_mode === 'by_room';
  const taken = new Set(tenancies.map((t) => t.roomId).filter(Boolean));
  const vacant = bundle.rooms.filter((r) => !taken.has(r.id));
  const roomOptions = [...vacant.map((r) => ({ value: r.id, label: r.name })), ...(byRoom ? [] : [{ value: WHOLE, label: 'Whole property' }])];
  const chosenRoom = room ?? (byRoom ? null : WHOLE);
  const roomName = vacant.find((r) => r.id === chosenRoom)?.name;

  const occ = Number(occupants);
  const errors = {
    room: !chosenRoom ? 'Choose the room.' : null,
    start: !ukToIso(start) ? 'Enter the start date, e.g. 01/12/2026.' : null,
    end: end && (!ukToIso(end) || (ukToIso(start) && ukToIso(end)! < ukToIso(start)!)) ? 'The end date must be after the start date.' : null,
    occ: !Number.isInteger(occ) || occ < 1 || occ > 20 ? 'Enter 1 to 20 people.' : null,
    notes: notes.length > 500 ? 'Keep it under 500 characters.' : null,
  };

  async function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean) || !chosenRoom) return;
    setBusy(true);
    setError(null);
    let tenancyId: string | null = null;
    try {
      tenancyId = await createTenancy({
        propertyId: p.id,
        roomId: chosenRoom === WHOLE ? null : chosenRoom,
        householdLabel: (household.trim() || (roomName ? `${roomName} household` : 'Household')).slice(0, 60),
        occupants: occ,
        startDate: ukToIso(start)!,
        endDate: end ? ukToIso(end) : null,
      });
      if (notes.trim()) await saveSafeNotes(tenancyId, notes.trim());
      setCreated(await createInvite(tenancyId));
    } catch (e) {
      // Don't leave a half-made tenancy behind if the code couldn't be created.
      if (tenancyId) await endTenancy(tenancyId).catch(() => undefined);
      setError(friendlyError(e, 'We could not create the invite. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Screen title="Invite created" subtitle={address} back>
        <Banner tone="verified" text={`✓ Invite ready${roomName ? ` for ${roomName}` : ''}. Share the code with your tenant.`} />
        <InviteCodeCard code={created.code} expiresAt={created.expiresAt} address={[p.address_line1, p.town].join(', ')} />
        <Button label="Done" onPress={() => router.replace(`/property/${p.id}`)} />
      </Screen>
    );
  }

  return (
    <Screen title="Invite a tenant" subtitle={address} back>
      {error ? <Banner text={error} /> : null}
      <Card tone="tint" animate={false}>
        <AppText variant="small" style={{ color: colors.teal }}>
          You set these details. The tenant can’t change them.
        </AppText>
      </Card>

      {byRoom && vacant.length === 0 ? (
        <Banner tone="attention" text="Every room has a tenant or a pending invite. Add a room on the property page, or remove a tenant first." />
      ) : (
        <ChoiceChips label={byRoom ? 'Room' : 'Room or unit'} value={chosenRoom} onChange={setRoom} options={roomOptions} />
      )}
      {touched && errors.room ? (
        <AppText variant="small" style={{ color: colors.emergency }} accessibilityRole="alert">
          {errors.room}
        </AppText>
      ) : null}

      <DateField label="Tenancy start date" value={start} onChange={setStart} showError={touched} />
      <DateField label="End date (optional)" value={end} onChange={setEnd} showError={touched} />
      {touched && errors.end ? (
        <AppText variant="small" style={{ color: colors.emergency }} accessibilityRole="alert">
          {errors.end}
        </AppText>
      ) : null}

      <SectionTitle hint="Used to check whether the property may need an HMO licence.">Who will live here</SectionTitle>
      <TextField
        label="Household name"
        value={household}
        onChangeText={setHousehold}
        placeholder={roomName ? `${roomName} household` : 'e.g. Walsh family'}
        hint="People who live together (a couple or family) share one household name."
        maxLength={60}
      />
      <NumberField label="Number of people" value={occupants} onChange={setOccupants} max={20} showError={touched} />

      <SectionTitle hint="Private: you and your managers only.">Safe-access notes</SectionTitle>
      <TextField
        label="Safe-access notes (optional)"
        value={notes}
        onChangeText={setNotes}
        multiline
        maxLength={500}
        placeholder="e.g. Needs help leaving the building quickly"
        hint="Keep it brief and practical. Don’t record a diagnosis."
        error={touched ? errors.notes : null}
      />

      <AppText variant="small" style={{ marginTop: 6 }}>
        The code works once and expires in 7 days.
      </AppText>
      <Button label="Create invite code" onPress={() => void submit()} loading={busy} disabled={byRoom && vacant.length === 0} />
    </Screen>
  );
}
