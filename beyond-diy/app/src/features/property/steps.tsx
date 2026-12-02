/**
 * The add-property steps. Each step loads its own starting values, saves when
 * the person taps Next/Save, and is reused by the edit screens.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { ChoiceChips, DateField, MultiChips, NumberField, SectionTitle, SwitchRow, toIntOrNull, toTextOrNull } from '@/components/form';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { isoToUk, ukToIso } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

import {
  createProperty,
  ensureRooms,
  replaceAlarms,
  saveAccessNotes,
  saveFireSystem,
  saveHmoDetails,
  setOwnerType,
  updateProperty,
  upsertCertificate,
  type AlarmInput,
  type AlarmPower,
  type Certificate,
  type HeatingFuel,
  type MyOrg,
  type PropertyBundle,
  type PropertyType,
  type PropertyUse,
} from './api';

export type StepProps = {
  org: MyOrg;
  bundle: PropertyBundle | null; // null when creating
  registration?: Certificate | null;
  isHomeowner: boolean;
  submitLabel: string;
  onDone: (propertyId: string) => void;
};

const POSTCODE = /^BT[0-9]{1,2} ?[0-9][A-Z]{2}$/;
const PHONE = /^\+?[0-9 ]{7,20}$/;

function useSaver() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      const msg = e instanceof Error && /^(Only photos|That file)/.test(e.message) ? e.message : friendlyError(e, 'We could not save this. Check your connection and try again.');
      setError(msg);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

// ============================================================ Step 1: the basics
export function BasicsStep({ org, bundle, registration, isHomeowner, submitLabel, onDone }: StepProps) {
  const p = bundle?.property;
  const [line1, setLine1] = useState(p?.address_line1 ?? '');
  const [line2, setLine2] = useState(p?.address_line2 ?? '');
  const [town, setTown] = useState(p?.town ?? 'Belfast');
  const [postcode, setPostcode] = useState(p?.postcode ?? '');
  const [nickname, setNickname] = useState(p?.nickname ?? '');
  const [type, setType] = useState<PropertyType | null>(p?.property_type ?? null);
  const [byRoom, setByRoom] = useState(p?.letting_mode === 'by_room');
  const [use, setUse] = useState<PropertyUse>(p?.property_use ?? 'residential');
  const [ownerType, setOwnerTypeState] = useState<'individual' | 'company'>(org.owner_type === 'company' ? 'company' : 'individual');
  const [lrsRef, setLrsRef] = useState(registration?.reference ?? '');
  const [lrsExpiry, setLrsExpiry] = useState(isoToUk(registration?.expires_on));
  const [hmo, setHmo] = useState(p?.declared_hmo ?? false);
  const [touched, setTouched] = useState(false);
  const { busy, error, run } = useSaver();

  const pc = postcode.trim().toUpperCase().replace(/\s+/, ' ');
  const errors = {
    line1: !line1.trim() ? 'Enter the first line of the address.' : null,
    town: !town.trim() ? 'Enter the town.' : null,
    postcode: !POSTCODE.test(pc) ? 'Enter a Northern Ireland postcode, e.g. BT7 1AB.' : null,
    type: !type ? 'Choose the property type.' : null,
    lrsExpiry: lrsExpiry && !ukToIso(lrsExpiry) ? 'Use a real date.' : null,
  };

  function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean) || !type) return;
    void run(async () => {
      const fields = {
        address_line1: line1.trim(),
        address_line2: toTextOrNull(line2),
        town: town.trim(),
        postcode: pc,
        nickname: toTextOrNull(nickname),
        property_type: type,
        letting_mode: !isHomeowner && byRoom ? ('by_room' as const) : ('whole_property' as const),
        property_use: isHomeowner ? ('residential' as const) : use,
        declared_hmo: !isHomeowner && hmo,
      };
      let id = p?.id;
      if (id) await updateProperty(id, fields);
      else id = await createProperty(org.id, { heating_fuel: 'oil', ...fields });

      if (!isHomeowner && org.isLead) {
        if (ownerType !== org.owner_type) await setOwnerType(org.id, ownerType);
        if (lrsRef.trim()) {
          await upsertCertificate(org.id, null, 'landlord_registration', {
            reference: lrsRef.trim().slice(0, 80),
            expires_on: ukToIso(lrsExpiry),
            issued_by_name: 'Landlord Registration Scheme',
          });
        }
      }
      onDone(id);
    });
  }

  return (
    <>
      {error ? <Banner text={error} /> : null}
      <SectionTitle>Address</SectionTitle>
      <TextField label="Address line 1" value={line1} onChangeText={setLine1} autoComplete="street-address" error={touched ? errors.line1 : null} />
      <TextField label="Address line 2 (optional)" value={line2} onChangeText={setLine2} />
      <TextField label="Town" value={town} onChangeText={setTown} error={touched ? errors.town : null} />
      <TextField label="Postcode" value={postcode} onChangeText={setPostcode} autoCapitalize="characters" autoComplete="postal-code" maxLength={8} error={touched ? errors.postcode : null} />
      <TextField
        label={isHomeowner ? 'Name (optional), e.g. Home' : 'Name or reference, e.g. University Ave house'}
        value={nickname}
        onChangeText={setNickname}
        maxLength={80}
      />

      <ChoiceChips
        label="Property type"
        value={type}
        onChange={setType}
        options={[
          { value: 'house', label: 'House' },
          { value: 'flat', label: 'Flat' },
          { value: 'bungalow', label: 'Bungalow' },
          { value: 'maisonette', label: 'Maisonette' },
          { value: 'other', label: 'Other' },
        ]}
      />
      {touched && errors.type ? (
        <AppText variant="small" style={{ color: colors.emergency }} accessibilityRole="alert">
          {errors.type}
        </AppText>
      ) : null}

      {!isHomeowner ? (
        <>
          <SwitchRow label="Let room by room" hint="Each room has its own tenancy" value={byRoom} onChange={setByRoom} />
          <ChoiceChips
            label="Use"
            value={use}
            onChange={setUse}
            options={[
              { value: 'residential', label: 'Residential' },
              { value: 'commercial', label: 'Commercial' },
              { value: 'mixed', label: 'Both' },
            ]}
          />
          {org.isLead ? (
            <>
              <ChoiceChips
                label="Owner"
                value={ownerType}
                onChange={setOwnerTypeState}
                options={[
                  { value: 'individual', label: 'Individual' },
                  { value: 'company', label: 'Company' },
                ]}
              />
              <TextField
                label="Landlord Registration number"
                value={lrsRef}
                onChangeText={setLrsRef}
                autoCapitalize="characters"
                hint="One registration covers all your properties. It lasts 3 years."
              />
              <DateField label="Registration expiry (optional)" value={lrsExpiry} onChange={setLrsExpiry} showError={touched} />
            </>
          ) : null}
          <SwitchRow label="This is an HMO" hint="Three or more people, more than two households" value={hmo} onChange={setHmo} />
        </>
      ) : null}

      <Button label={submitLabel} onPress={submit} loading={busy} />
    </>
  );
}

// ============================================================ Step 2: the building
const FUELS: { value: HeatingFuel; label: string }[] = [
  { value: 'oil', label: 'Oil' },
  { value: 'mains_gas', label: 'Mains gas' },
  { value: 'lpg', label: 'LPG' },
  { value: 'electric', label: 'Electric' },
  { value: 'heat_pump', label: 'Heat pump' },
  { value: 'solid_fuel', label: 'Solid fuel' },
  { value: 'other', label: 'Other' },
];

export function BuildingStep({ bundle, isHomeowner, submitLabel, onDone }: StepProps) {
  const p = bundle!.property;
  const [bedrooms, setBedrooms] = useState(p.bedrooms?.toString() ?? '');
  const [fuel, setFuel] = useState<HeatingFuel>(p.heating_fuel);
  const [gas, setGas] = useState(p.has_gas_supply || p.heating_fuel === 'mains_gas');
  const [solid, setSolid] = useState(p.has_solid_fuel_appliance || p.heating_fuel === 'solid_fuel');
  const [tankLocation, setTankLocation] = useState(p.oil_tank_location ?? '');
  const [bunded, setBunded] = useState(p.oil_tank_bunded ?? false);
  const [tankService, setTankService] = useState(isoToUk(p.oil_tank_last_serviced_on));
  const [access, setAccess] = useState(bundle!.accessNotes ?? '');
  const [oohName, setOohName] = useState(p.out_of_hours_contact_name ?? '');
  const [oohPhone, setOohPhone] = useState(p.out_of_hours_contact_phone ?? '');
  const [stopcock, setStopcock] = useState(p.stopcock_location ?? '');
  const [fuse, setFuse] = useState(p.fuse_board_location ?? '');
  const [pets, setPets] = useState(p.pets_allowed);
  const [petRules, setPetRules] = useState(p.pets_conditions ?? '');
  const [touched, setTouched] = useState(false);
  const { busy, error, run } = useSaver();

  const bedN = toIntOrNull(bedrooms);
  const errors = {
    bedrooms: bedrooms && (bedN === null || bedN > 50) ? 'x' : null,
    phone: oohPhone.trim() && !PHONE.test(oohPhone.trim()) ? 'Enter a phone number, e.g. +44 7700 900123.' : null,
    service: tankService && !ukToIso(tankService) ? 'x' : null,
  };

  function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    void run(async () => {
      await updateProperty(p.id, {
        bedrooms: bedN,
        heating_fuel: fuel,
        has_gas_supply: gas,
        has_solid_fuel_appliance: solid,
        oil_tank_location: fuel === 'oil' ? toTextOrNull(tankLocation) : null,
        oil_tank_bunded: fuel === 'oil' ? bunded : null,
        oil_tank_last_serviced_on: fuel === 'oil' ? ukToIso(tankService) : null,
        out_of_hours_contact_name: toTextOrNull(oohName),
        out_of_hours_contact_phone: toTextOrNull(oohPhone),
        stopcock_location: toTextOrNull(stopcock),
        fuse_board_location: toTextOrNull(fuse),
        pets_allowed: isHomeowner ? false : pets,
        pets_conditions: !isHomeowner && pets ? toTextOrNull(petRules) : null,
      });
      await saveAccessNotes(p.id, toTextOrNull(access));
      // A room-by-room property starts with one room per bedroom (rename them later).
      if (p.letting_mode === 'by_room' && bedN) await ensureRooms(p.id, bedN);
      onDone(p.id);
    });
  }

  return (
    <>
      {error ? <Banner text={error} /> : null}
      <NumberField label="Number of bedrooms" value={bedrooms} onChange={setBedrooms} max={50} showError={touched} />
      {p.letting_mode === 'by_room' && !bundle!.rooms.length ? (
        <AppText variant="small">We’ll create one room per bedroom. You can rename rooms on the property page.</AppText>
      ) : null}

      <ChoiceChips label="Main heating" value={fuel} onChange={setFuel} options={FUELS} />
      <SwitchRow label="Gas supply" hint="Meter and appliances" value={gas} onChange={setGas} />
      <SwitchRow label="Solid-fuel appliance" hint="Open fire or stove" value={solid} onChange={setSolid} />

      {fuel === 'oil' ? (
        <>
          <SectionTitle hint="Oil heats most homes in Northern Ireland.">Oil tank</SectionTitle>
          <TextField label="Where is the tank?" value={tankLocation} onChangeText={setTankLocation} placeholder="e.g. Rear yard, left of back door" />
          <SwitchRow label="Bunded tank" hint="Has an outer skin to catch leaks" value={bunded} onChange={setBunded} />
          <DateField label="Boiler last serviced (optional)" value={tankService} onChange={setTankService} showError={touched} />
        </>
      ) : null}

      <SectionTitle>Access and emergencies</SectionTitle>
      <TextField
        label="Key safe or entry instructions"
        value={access}
        onChangeText={setAccess}
        multiline
        maxLength={2000}
        hint={isHomeowner ? 'Shared only with the tradesperson you accept.' : 'Private: you and your managers only. Shared with a tradesperson after they accept a job.'}
      />
      <TextField label="Out-of-hours emergency contact name" value={oohName} onChangeText={setOohName} />
      <TextField label="Out-of-hours phone" value={oohPhone} onChangeText={setOohPhone} keyboardType="phone-pad" error={touched ? errors.phone : null} />
      <TextField label="Stopcock location" value={stopcock} onChangeText={setStopcock} placeholder="e.g. Under kitchen sink" />
      <TextField label="Fuse board location" value={fuse} onChangeText={setFuse} placeholder="e.g. Hall cupboard" />

      {!isHomeowner ? (
        <>
          <SwitchRow label="Pets allowed" hint="Tenants can add their pet" value={pets} onChange={setPets} />
          {pets ? <TextField label="Conditions" value={petRules} onChangeText={setPetRules} placeholder="e.g. One small dog, approval needed" /> : null}
        </>
      ) : null}

      <Button label={submitLabel} onPress={submit} loading={busy} />
    </>
  );
}

// ============================================================ Step 3: alarms (three separate systems)
type SmokeLoc = 'Bedrooms' | 'Landing' | 'Hallway' | 'Living room' | 'Kitchen';
type CoLoc = 'Next to gas appliance' | 'Boiler cupboard' | 'Solid-fuel room' | 'Oil boiler room';
const SMOKE_LOCS: SmokeLoc[] = ['Bedrooms', 'Landing', 'Hallway', 'Living room', 'Kitchen'];
const CO_LOCS: CoLoc[] = ['Next to gas appliance', 'Boiler cupboard', 'Solid-fuel room', 'Oil boiler room'];

export function AlarmsStep({ bundle, isHomeowner, submitLabel, onDone }: StepProps) {
  const p = bundle!.property;
  const smokeExisting = bundle!.alarms.filter((a) => a.kind !== 'carbon_monoxide');
  const coExisting = bundle!.alarms.filter((a) => a.kind === 'carbon_monoxide');

  const [smokeLocs, setSmokeLocs] = useState<SmokeLoc[]>(
    smokeExisting.map((a) => a.location_label).filter((l): l is SmokeLoc => (SMOKE_LOCS as string[]).includes(l)),
  );
  const [power, setPower] = useState<AlarmPower>(smokeExisting[0]?.power ?? 'mains_with_backup');
  const [interlinked, setInterlinked] = useState(smokeExisting.length ? smokeExisting.every((a) => a.interlinked) : true);
  const [tested, setTested] = useState(isoToUk(smokeExisting[0]?.last_tested_on));
  const [smokeExpiry, setSmokeExpiry] = useState(isoToUk(smokeExisting[0]?.expires_on));

  const [hasSystem, setHasSystem] = useState(!!bundle!.fire);
  const [grade, setGrade] = useState<'A' | 'B' | 'C' | 'D'>(bundle!.fire?.grade ?? 'D');
  const [certExpiry, setCertExpiry] = useState(isoToUk(bundle!.fire?.certificate_expires_on));

  const [coLocs, setCoLocs] = useState<CoLoc[]>(coExisting.map((a) => a.location_label).filter((l): l is CoLoc => (CO_LOCS as string[]).includes(l)));
  const [coExpiry, setCoExpiry] = useState(isoToUk(coExisting[0]?.expires_on));
  const [touched, setTouched] = useState(false);
  const { busy, error, run } = useSaver();

  const needsCo = p.has_gas_supply || p.has_solid_fuel_appliance || ['mains_gas', 'lpg', 'oil', 'solid_fuel'].includes(p.heating_fuel);
  const badDate = [tested, smokeExpiry, certExpiry, coExpiry].some((d) => d && !ukToIso(d));

  function submit() {
    setTouched(true);
    if (badDate) return;
    void run(async () => {
      const smokeRows: AlarmInput[] = smokeLocs.map((loc) => ({
        kind: loc === 'Kitchen' ? 'heat' : 'smoke',
        location_label: loc,
        power,
        interlinked,
        last_tested_on: ukToIso(tested),
        expires_on: ukToIso(smokeExpiry),
      }));
      const coRows: AlarmInput[] = coLocs.map((loc) => ({
        kind: 'carbon_monoxide',
        location_label: loc,
        power: 'sealed_battery',
        interlinked: false,
        last_tested_on: null,
        expires_on: ukToIso(coExpiry),
      }));
      await replaceAlarms(p.id, 'smoke_heat', smokeRows);
      await replaceAlarms(p.id, 'co', coRows);
      await saveFireSystem(p.id, hasSystem ? { grade, category: null, certificate_expires_on: ukToIso(certExpiry) } : null);
      onDone(p.id);
    });
  }

  return (
    <>
      {error ? <Banner text={error} /> : null}
      <SectionTitle hint="Heat alarm in the kitchen, smoke alarms elsewhere.">Smoke and heat alarms</SectionTitle>
      <MultiChips label="Where are they?" values={smokeLocs} onChange={setSmokeLocs} options={SMOKE_LOCS.map((l) => ({ value: l, label: l }))} />
      <ChoiceChips
        label="Power"
        value={power}
        onChange={setPower}
        options={[
          { value: 'mains_with_backup', label: 'Mains' },
          { value: 'sealed_battery', label: 'Sealed battery' },
          { value: 'replaceable_battery', label: 'Battery' },
        ]}
      />
      <SwitchRow label="Interlinked" hint="When one sounds, they all sound" value={interlinked} onChange={setInterlinked} />
      {!isHomeowner && smokeLocs.length > 0 && !interlinked ? (
        <Banner tone="attention" text="For private tenancies in Northern Ireland, smoke and heat alarms must be interlinked (confirm with the DfC guidance)." />
      ) : null}
      <DateField label="Last tested" value={tested} onChange={setTested} showError={touched} />
      <DateField label="Alarm expiry date (optional)" value={smokeExpiry} onChange={setSmokeExpiry} showError={touched} hint="Printed on the alarm. Replace before this date." />

      {!isHomeowner ? (
        <>
          <SectionTitle>Fire detection and alarm system</SectionTitle>
          <SwitchRow label="This property has a fire alarm system" hint="Interlinked, with a control panel" value={hasSystem} onChange={setHasSystem} />
          {hasSystem ? (
            <>
              <ChoiceChips
                label="Grade"
                value={grade}
                onChange={setGrade}
                options={[
                  { value: 'A', label: 'Grade A' },
                  { value: 'B', label: 'Grade B' },
                  { value: 'C', label: 'Grade C' },
                  { value: 'D', label: 'Grade D' },
                ]}
              />
              {grade !== 'D' ? (
                <>
                  <AppText variant="small">Certificates are needed for grades A, B and C (confirm). Upload it on the property page or in the documents step.</AppText>
                  <DateField label="Certificate expiry" value={certExpiry} onChange={setCertExpiry} showError={touched} />
                </>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      <SectionTitle hint="Near any gas, oil or solid-fuel appliance.">Carbon monoxide alarms</SectionTitle>
      <MultiChips label="Where are they?" values={coLocs} onChange={setCoLocs} options={CO_LOCS.map((l) => ({ value: l, label: l }))} />
      {needsCo && coLocs.length === 0 ? (
        <Banner tone="attention" text="This property has a fuel-burning appliance. A carbon monoxide alarm is needed nearby (confirm)." />
      ) : null}
      {coLocs.length > 0 ? <DateField label="Alarm expiry date" value={coExpiry} onChange={setCoExpiry} showError={touched} /> : null}

      <Button label={submitLabel} onPress={submit} loading={busy} />
    </>
  );
}

// ============================================================ Step 4: HMO licence details
export function HmoDetailsStep({ bundle, submitLabel, onDone }: StepProps) {
  const h = bundle!.hmo;
  const [number, setNumber] = useState(h?.licence_number ?? '');
  const [ends, setEnds] = useState(isoToUk(h?.licence_expires_on));
  const [holders, setHolders] = useState(h?.licence_holders ?? '');
  const [agent, setAgent] = useState(h?.managing_agent_name ?? '');
  const [maxOcc, setMaxOcc] = useState(h?.max_occupants?.toString() ?? '');
  const [kitchens, setKitchens] = useState(h?.shared_kitchens?.toString() ?? '');
  const [bathrooms, setBathrooms] = useState(h?.shared_bathrooms?.toString() ?? '');
  const [planning, setPlanning] = useState(h?.planning_reference ?? '');
  const [district, setDistrict] = useState(h?.council_district ?? '');
  const [touched, setTouched] = useState(false);
  const { busy, error, run } = useSaver();

  const occ = toIntOrNull(maxOcc);
  const errors = {
    ends: ends && !ukToIso(ends),
    occ: maxOcc !== '' && (occ === null || occ < 3 || occ > 100),
    k: kitchens !== '' && Number(kitchens) > 20,
    b: bathrooms !== '' && Number(bathrooms) > 30,
  };

  function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    void run(async () => {
      await saveHmoDetails(bundle!.property.id, {
        licence_number: toTextOrNull(number),
        licence_expires_on: ukToIso(ends),
        licence_holders: toTextOrNull(holders),
        managing_agent_name: toTextOrNull(agent),
        max_occupants: occ,
        shared_kitchens: toIntOrNull(kitchens),
        shared_bathrooms: toIntOrNull(bathrooms),
        planning_reference: toTextOrNull(planning),
        council_district: toTextOrNull(district),
      });
      onDone(bundle!.property.id);
    });
  }

  return (
    <>
      {error ? <Banner text={error} /> : null}
      <TextField label="HMO licence number" value={number} onChangeText={setNumber} autoCapitalize="characters" />
      <DateField label="Licence ends" value={ends} onChange={setEnds} showError={touched} />
      <TextField label="Licence holder name(s)" value={holders} onChangeText={setHolders} />
      <TextField label="Managing agent named on the licence" value={agent} onChangeText={setAgent} hint="A managing agent must be named on the licence and pass the council’s fit and proper test (confirm)." />
      <TextField
        label="Maximum occupants"
        value={maxOcc}
        onChangeText={(v) => setMaxOcc(v.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        error={touched && errors.occ ? 'An HMO licence is for 3 to 100 people.' : null}
      />
      <AppText variant="small">Rooms: {bundle!.rooms.length} (manage them on the property page)</AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <NumberField label="Shared kitchens" value={kitchens} onChange={setKitchens} max={20} showError={touched} />
        </View>
        <View style={{ flex: 1 }}>
          <NumberField label="Shared bathrooms" value={bathrooms} onChange={setBathrooms} max={30} showError={touched} />
        </View>
      </View>
      <TextField label="Planning permission or CLEUD reference" value={planning} onChangeText={setPlanning} autoCapitalize="characters" />
      <TextField label="Council district" value={district} onChangeText={setDistrict} placeholder="e.g. Belfast" />
      <Card tone="tint" animate={false}>
        <AppText variant="small" style={{ color: colors.teal }}>
          These details help you keep your licence in order. You remain responsible for your licence.
        </AppText>
      </Card>
      <Button label={submitLabel} onPress={submit} loading={busy} />
    </>
  );
}
