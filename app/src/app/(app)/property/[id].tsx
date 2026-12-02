import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, TextField } from '@/components/ui';
import { addRoom, loadMyOrg, loadPropertyBundle, type PropertyBundle } from '@/features/property/api';
import { DocumentsList } from '@/features/property/documents';
import { TenantsSection } from '@/features/tenancy/tenants-section';
import { HistorySection } from '@/features/evidence/history-section';
import { PropertyManagersSection } from '@/features/managers/property-managers-section';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { expiryState, isoToUk } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';

const FUEL: Record<string, string> = {
  oil: 'Oil',
  mains_gas: 'Mains gas',
  lpg: 'LPG',
  electric: 'Electric',
  heat_pump: 'Heat pump',
  solid_fuel: 'Solid fuel',
  other: 'Other',
  none: 'None',
};

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
      <AppText variant="small">{label}</AppText>
      <AppText style={{ flex: 1, textAlign: 'right' }}>{value}</AppText>
    </View>
  );
}

function EditButton({ id, section }: { id: string; section: string }) {
  return <Button label="Edit" kind="secondary" icon="create-outline" onPress={() => router.push({ pathname: '/property/edit', params: { id, section } })} />;
}

export default function PropertyPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const q = useQuery(async () => {
    const [bundle, org] = await Promise.all([loadPropertyBundle(id), loadMyOrg()]);
    return { bundle, org };
  });

  if (q.loading && !q.data) {
    return (
      <Screen title="Property" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data?.bundle) {
    return (
      <Screen title="Property" back>
        <ErrorState message={q.error ?? 'This property is not available to you.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const b: PropertyBundle = q.data.bundle;
  const p = b.property;
  // Documents need the property's organisation; landlords, managers and team members all act for it.
  const orgForDocs = q.data.org && q.data.org.id === p.organisation_id ? q.data.org : { id: p.organisation_id, kind: 'landlord' as const, owner_type: 'individual' as const, isLead: false };
  const isHomeowner = profile?.account_type === 'homeowner';
  const smoke = b.alarms.filter((a) => a.kind !== 'carbon_monoxide');
  const co = b.alarms.filter((a) => a.kind === 'carbon_monoxide');

  return (
    <Screen title={p.nickname ?? p.address_line1} subtitle={`${p.address_line1}, ${p.town} ${p.postcode}`} back refreshing={q.loading} onRefresh={q.reload}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
        {p.declared_hmo ? <Chip label="HMO" tone="navy" /> : null}
        {p.letting_mode === 'by_room' ? <Chip label="Rooms" /> : null}
        <Chip label={p.property_use === 'commercial' ? 'Commercial' : p.property_use === 'mixed' ? 'Mixed use' : 'Residential'} tone={p.property_use === 'commercial' ? 'grey' : 'teal'} />
      </View>

      {b.hmoCheck?.may_need_hmo_licence && !p.declared_hmo ? (
        <Card tone="attention" animate={false}>
          <AppText variant="bodyBold">Check whether this needs an HMO licence</AppText>
          <AppText>
            {b.hmoCheck.occupants} people from {b.hmoCheck.households} households live here. In Northern Ireland that may make it an HMO. Please check
            with the NI HMO Unit (confirm). HMO tools are optional, but a licence may still be required.
          </AppText>
          <Button label="Update HMO status" kind="secondary" onPress={() => router.push({ pathname: '/property/edit', params: { id: p.id, section: 'basics' } })} />
        </Card>
      ) : null}

      <Button label="Report a problem here" icon="construct" onPress={() => router.push({ pathname: '/report/new', params: { propertyId: p.id } })} />

      {p.letting_mode === 'by_room' ? <RoomsSection bundle={b} onChanged={q.reload} /> : null}

      <SectionTitle>The basics</SectionTitle>
      <Card animate={false}>
        <Row label="Address" value={[p.address_line1, p.address_line2, p.town, p.postcode].filter(Boolean).join(', ')} />
        <Row label="Type" value={`${p.property_type[0].toUpperCase()}${p.property_type.slice(1)}${p.letting_mode === 'by_room' ? ', let by room' : ''}`} />
        {!isHomeowner ? <Row label="HMO" value={p.declared_hmo ? 'Yes' : 'No'} /> : null}
        <EditButton id={p.id} section="basics" />
      </Card>

      <SectionTitle>The building</SectionTitle>
      <Card animate={false}>
        <Row label="Bedrooms" value={p.bedrooms ?? 'Not set'} />
        <Row label="Main heating" value={FUEL[p.heating_fuel]} />
        <Row label="Gas supply" value={p.has_gas_supply ? 'Yes' : 'No'} />
        <Row label="Solid-fuel appliance" value={p.has_solid_fuel_appliance ? 'Yes' : 'No'} />
        {p.heating_fuel === 'oil' ? (
          <Row label="Oil tank" value={[p.oil_tank_location, p.oil_tank_bunded ? 'bunded' : p.oil_tank_bunded === false ? 'not bunded' : null].filter(Boolean).join(', ') || 'Not set'} />
        ) : null}
        <Row label="Stopcock" value={p.stopcock_location ?? 'Not set'} />
        <Row label="Fuse board" value={p.fuse_board_location ?? 'Not set'} />
        <Row label="Out of hours" value={[p.out_of_hours_contact_name, p.out_of_hours_contact_phone].filter(Boolean).join(', ') || 'Not set'} />
        {!isHomeowner ? <Row label="Pets" value={p.pets_allowed ? p.pets_conditions ?? 'Allowed' : 'Not allowed'} /> : null}
        <EditButton id={p.id} section="building" />
      </Card>

      <SectionTitle>Alarms</SectionTitle>
      <Card animate={false}>
        <Row label="Smoke and heat" value={smoke.length ? `${smoke.length} (${smoke.every((a) => a.interlinked) ? 'interlinked' : 'not interlinked'})` : 'None recorded'} />
        {smoke[0]?.last_tested_on ? <Row label="Last tested" value={isoToUk(smoke[0].last_tested_on)} /> : null}
        {!isHomeowner ? <Row label="Fire alarm system" value={b.fire ? `Grade ${b.fire.grade}` : 'None'} /> : null}
        <Row label="Carbon monoxide" value={co.length ? `${co.length}${co[0].expires_on ? `, ${expiryState(co[0].expires_on).label.toLowerCase()}` : ''}` : 'None recorded'} />
        {!isHomeowner && smoke.length > 0 && !smoke.every((a) => a.interlinked) ? (
          <Banner tone="attention" text="Smoke and heat alarms in private lets must be interlinked (confirm)." />
        ) : null}
        <EditButton id={p.id} section="alarms" />
      </Card>

      {p.declared_hmo ? (
        <>
          <SectionTitle>HMO licence</SectionTitle>
          <Card animate={false}>
            <Row label="Licence number" value={b.hmo?.licence_number ?? 'Not set'} />
            <Row label="Licence ends" value={b.hmo?.licence_expires_on ? expiryState(b.hmo.licence_expires_on).label : 'Not set'} />
            <Row label="Managing agent" value={b.hmo?.managing_agent_name ?? 'Not set'} />
            <Row label="Maximum occupants" value={b.hmo?.max_occupants ?? 'Not set'} />
            <EditButton id={p.id} section="hmo" />
          </Card>
        </>
      ) : null}

      {!isHomeowner ? (
        <>
          <SectionTitle hint={p.declared_hmo ? 'What the council needs' : 'Safety certificates'}>{p.declared_hmo ? 'HMO documents' : 'Certificates'}</SectionTitle>
          <DocumentsList bundle={b} org={orgForDocs} hmoMode={p.declared_hmo} onChanged={q.reload} />
        </>
      ) : null}

      {!isHomeowner ? <PropertyManagersSection propertyId={p.id} isOwner={profile?.account_type === 'owner'} /> : null}
      {!isHomeowner ? <TenantsSection propertyId={p.id} /> : null}
      <HistorySection propertyId={p.id} />
    </Screen>
  );
}

function RoomsSection({ bundle, onChanged }: { bundle: PropertyBundle; onChanged: () => void }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [floor, setFloor] = useState('');
  const [size, setSize] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const occupied = bundle.rooms.filter((r) => r.occupied).length;

  async function save() {
    const n = name.trim();
    const s = size.trim() === '' ? null : Number(size.replace(',', '.'));
    if (!n) return setError('Give the room a name, e.g. Room 5.');
    if (bundle.rooms.some((r) => r.name.toLowerCase() === n.toLowerCase())) return setError('There is already a room with that name.');
    if (s !== null && (!Number.isFinite(s) || s <= 0 || s > 500)) return setError('Size must be in square metres, e.g. 10.5.');
    setBusy(true);
    setError(null);
    try {
      await addRoom(bundle.property.id, n.slice(0, 60), floor.trim() || null, s);
      setAdding(false);
      setName('');
      setFloor('');
      setSize('');
      onChanged();
    } catch (e) {
      setError(friendlyError(e, 'We could not add the room.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle hint={`${bundle.rooms.length} rooms · ${occupied} occupied`}>Rooms</SectionTitle>
      {bundle.rooms.length === 0 ? <AppText variant="small">No rooms yet. Add the bedrooms in The building, or add rooms below.</AppText> : null}
      {bundle.rooms.map((r) => (
        <Card key={r.id} animate={false}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyBold">{r.name}</AppText>
              <AppText variant="small">
                {[r.occupant ?? (r.occupied ? 'Tenant' : 'No tenant yet'), r.floor_label, r.size_sqm ? `${r.size_sqm} m²` : null].filter(Boolean).join(' · ')}
              </AppText>
            </View>
            <Chip label={r.occupied ? 'Occupied' : 'Vacant'} tone={r.occupied ? 'teal' : 'grey'} />
          </View>
        </Card>
      ))}
      {error ? <Banner text={error} /> : null}
      {adding ? (
        <Card tone="outline" animate={false}>
          <TextField label="Room name" value={name} onChangeText={setName} placeholder="e.g. Room 5" maxLength={60} />
          <TextField label="Floor (optional)" value={floor} onChangeText={setFloor} placeholder="e.g. First" maxLength={30} />
          <TextField label="Size in m² (optional)" value={size} onChangeText={setSize} keyboardType="decimal-pad" maxLength={6} />
          <Button label="Save room" onPress={() => void save()} loading={busy} />
          <Button label="Cancel" kind="secondary" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button label="Add a room" kind="secondary" icon="add" onPress={() => setAdding(true)} />
      )}
    </>
  );
}
