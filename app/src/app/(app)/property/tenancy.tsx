import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DateField, NumberField, SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, TextField } from '@/components/ui';
import { loadPropertyBundle } from '@/features/property/api';
import { createInvite, endTenancy, loadTenancy, saveSafeNotes, updateTenancy } from '@/features/tenancy/api';
import { InviteCodeCard } from '@/features/tenancy/invite-code-card';
import { inviteChip } from '@/features/tenancy/tenants-section';
import { useQuery } from '@/hooks/use-query';
import { isoToUk, ukToIso } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { Alert } from '@/lib/alert';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
      <AppText variant="small">{label}</AppText>
      <AppText style={{ flex: 1, textAlign: 'right' }}>{value}</AppText>
    </View>
  );
}

/** A tenancy, seen by the landlord or an assigned manager. */
export default function TenancyPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(async () => {
    const t = await loadTenancy(id);
    const b = t ? await loadPropertyBundle(t.propertyId) : null;
    return { t, b };
  });
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [household, setHousehold] = useState('');
  const [occupants, setOccupants] = useState('');
  const [end, setEnd] = useState('');
  const [notes, setNotes] = useState('');

  if (q.loading && !q.data) {
    return (
      <Screen title="Tenant" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data?.t || !q.data.b) {
    return (
      <Screen title="Tenant" back>
        <ErrorState message={q.error ?? 'This tenancy is not available to you.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const t = q.data.t;
  const p = q.data.b.property;
  const ended = t.status === 'ended';
  const petConflict = t.hasPets && !p.pets_allowed;

  function startEditing() {
    setHousehold(t.householdLabel);
    setOccupants(String(t.occupants));
    setEnd(isoToUk(t.endDate));
    setNotes(t.safeNotes ?? '');
    setEditing(true);
  }

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  function saveEdits() {
    const occ = Number(occupants);
    if (!household.trim()) return setError('Enter a household name.');
    if (!Number.isInteger(occ) || occ < 1 || occ > 20) return setError('Enter 1 to 20 people.');
    if (end && (!ukToIso(end) || ukToIso(end)! < t.startDate)) return setError('The end date must be a real date after the start date.');
    if (notes.length > 500) return setError('Keep safe-access notes under 500 characters.');
    void act('save', async () => {
      await updateTenancy(t.id, { household_label: household.trim().slice(0, 60), occupants: occ, end_date: end ? ukToIso(end) : null });
      await saveSafeNotes(t.id, notes.trim() || null);
      setEditing(false);
      q.reload();
    });
  }

  function confirmEnd() {
    const joined = t.status === 'active';
    Alert.alert(
      joined ? 'Remove this tenant?' : 'Cancel this invite?',
      joined
        ? `${t.tenantName ?? 'The tenant'} will lose access to this property straight away. Their past reports stay in your records.`
        : 'The code will stop working straight away.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: joined ? 'Remove tenant' : 'Cancel invite',
          style: 'destructive',
          onPress: () =>
            void act('end', async () => {
              await endTenancy(t.id);
              router.replace(`/property/${p.id}`);
            }),
        },
      ],
    );
  }

  return (
    <Screen title={t.tenantName ?? 'Waiting for tenant'} subtitle={[t.roomName, p.nickname ?? p.address_line1].filter(Boolean).join(' · ')} back refreshing={q.loading} onRefresh={q.reload}>
      <View style={{ flexDirection: 'row', marginBottom: 6 }}>{ended ? <Chip label="Ended" tone="grey" /> : inviteChip(t)}</View>
      {error ? <Banner text={error} /> : null}
      {petConflict ? (
        <Banner tone="attention" text={`This tenant recorded a pet (${t.petDetails ?? 'pet'}), but the property no longer allows pets. Please talk to your tenant.`} />
      ) : null}

      {code ? <InviteCodeCard code={code.code} expiresAt={code.expiresAt} address={[p.address_line1, p.town].join(', ')} /> : null}
      {!ended && t.status === 'awaiting_tenant' && !code ? (
        <Card tone="attention" animate={false}>
          <AppText variant="bodyBold">
            {t.invite.kind === 'active' ? `Code sent, expires ${isoToUk(t.invite.expiresAt.slice(0, 10))}` : t.invite.kind === 'expired' ? 'The code has expired' : 'No code yet'}
          </AppText>
          <AppText variant="small">For security, codes are only shown once. Make a new code if it was lost; the old one stops working.</AppText>
          <Button label="Make a new code" kind="secondary" icon="refresh" loading={busy === 'code'} onPress={() => void act('code', async () => setCode(await createInvite(t.id)))} />
        </Card>
      ) : null}

      <SectionTitle hint="Set by you. The tenant can’t change these.">Tenancy</SectionTitle>
      {editing ? (
        <Card tone="outline" animate={false}>
          <TextField label="Household name" value={household} onChangeText={setHousehold} maxLength={60} hint="People who live together share one household name." />
          <NumberField label="Number of people" value={occupants} onChange={setOccupants} max={20} showError />
          <DateField label="End date (optional)" value={end} onChange={setEnd} showError />
          <TextField label="Safe-access notes" value={notes} onChangeText={setNotes} multiline maxLength={500} hint="Private: you and your managers only. Keep it brief and practical. Don’t record a diagnosis." />
          <Button label="Save" onPress={saveEdits} loading={busy === 'save'} />
          <Button label="Cancel" kind="secondary" onPress={() => setEditing(false)} />
        </Card>
      ) : (
        <Card animate={false}>
          <Row label="Room" value={t.roomName ?? 'Whole property'} />
          <Row label="Start date" value={isoToUk(t.startDate)} />
          <Row label="End date" value={t.endDate ? isoToUk(t.endDate) : 'Not set'} />
          <Row label="Household" value={`${t.householdLabel} (${t.occupants} ${t.occupants === 1 ? 'person' : 'people'})`} />
          <Row label="Safe-access notes" value={t.safeNotes ?? 'None'} />
          {!ended ? <Button label="Edit" kind="secondary" icon="create-outline" onPress={startEditing} /> : null}
        </Card>
      )}

      {t.status === 'active' ? (
        <>
          <SectionTitle hint="Set by the tenant.">Tenant’s preferences</SectionTitle>
          <Card animate={false}>
            <Row label="Best visit times" value={t.bestVisitTimes ?? 'Not set'} />
            <Row label="Pets" value={t.hasPets ? (t.petDetails ?? 'Yes') : 'None'} />
            <Row label="Photos shared with tradesperson" value={t.photoConsent ? 'Yes' : 'No'} />
          </Card>
        </>
      ) : null}

      {!ended ? (
        <Button label={t.status === 'active' ? 'Remove tenant' : 'Cancel invite'} kind="secondary" icon="person-remove-outline" onPress={confirmEnd} loading={busy === 'end'} />
      ) : null}
    </Screen>
  );
}
