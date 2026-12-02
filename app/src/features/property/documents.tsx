/**
 * Safety certificates and the HMO documents the council asks for.
 * "We show gaps honestly. You remain responsible for your licence."
 * Certificates are stored once (certificates table) and reused for the HMO list.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DateField } from '@/components/form';
import { AppText, Banner, Button, Card, Checkbox, Chip } from '@/components/ui';
import { expiryState, isoToUk, ukToIso, type ExpiryState } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';

import { upsertCertificate, upsertHmoDoc, uploadPropertyFile, viewLink, type CertificateKind, type HmoDocKind, type MyOrg, type PropertyBundle } from './api';
import { chooseFile } from './pick-file';
import { Alert } from '@/lib/alert';
import { openExternal } from '@/lib/open-external';

type DocDef =
  | { key: string; label: string; source: 'cert'; kind: CertificateKind; hmoOnly: false; hint?: string }
  | { key: string; label: string; source: 'hmo'; kind: HmoDocKind; hmoOnly: true; hint?: string }
  | { key: string; label: string; source: 'co'; hmoOnly: false };

/** In the order of the design. List to confirm with the NI HMO Unit. */
export const DOCS: DocDef[] = [
  { key: 'eicr', label: 'Electrical report (EICR)', source: 'cert', kind: 'eicr', hmoOnly: false, hint: 'At least every 5 years' },
  { key: 'fire_cert', label: 'Fire alarm certificate', source: 'cert', kind: 'fire_alarm_certificate', hmoOnly: false },
  { key: 'emergency_lighting', label: 'Emergency lighting', source: 'hmo', kind: 'emergency_lighting', hmoOnly: true },
  { key: 'pat', label: 'Portable appliance test', source: 'hmo', kind: 'portable_appliance_test', hmoOnly: true },
  { key: 'epc', label: 'Energy certificate (EPC)', source: 'cert', kind: 'epc', hmoOnly: false, hint: 'Rating E or above may be needed (confirm)' },
  { key: 'gas', label: 'Gas safety certificate', source: 'cert', kind: 'gas_safety_record', hmoOnly: false, hint: 'Every year, by a Gas Safe engineer' },
  { key: 'chimney', label: 'Chimney and flue declaration', source: 'hmo', kind: 'chimney_flue_declaration', hmoOnly: true },
  { key: 'co', label: 'CO alarm expiry date', source: 'co', hmoOnly: false },
  { key: 'fra', label: 'Fire risk assessment', source: 'hmo', kind: 'fire_risk_assessment', hmoOnly: true },
  { key: 'evac', label: 'Evacuation plans (if needed)', source: 'hmo', kind: 'evacuation_plan', hmoOnly: true },
  { key: 'funding', label: 'Funding letter', source: 'hmo', kind: 'funding_letter', hmoOnly: true },
  { key: 'asb', label: 'Anti-social behaviour plan', source: 'hmo', kind: 'antisocial_behaviour_plan', hmoOnly: true },
  { key: 'ownership', label: 'Proof of ownership (solicitor)', source: 'hmo', kind: 'proof_of_ownership', hmoOnly: true },
];

type Status = ExpiryState & { filePath: string | null; autoNotApplicable: boolean; notApplicable: boolean; validUntil: string | null };

function statusFor(def: DocDef, b: PropertyBundle): Status {
  const p = b.property;
  const none = { filePath: null, autoNotApplicable: false, notApplicable: false, validUntil: null };
  if (def.source === 'co') {
    const co = b.alarms.filter((a) => a.kind === 'carbon_monoxide');
    if (co.length === 0) return { ...none, label: 'No CO alarm recorded', tone: 'attention' };
    const earliest = co.map((a) => a.expires_on).filter((d): d is string => !!d).sort()[0];
    return { ...none, ...(earliest ? expiryState(earliest) : { label: 'Expiry not recorded', tone: 'attention' as const }), validUntil: earliest ?? null };
  }
  if (def.source === 'cert') {
    const noGas = def.kind === 'gas_safety_record' && !p.has_gas_supply && !['mains_gas', 'lpg'].includes(p.heating_fuel);
    const noSystem = def.kind === 'fire_alarm_certificate' && (!b.fire || b.fire.grade === 'D');
    if (noGas || noSystem) return { ...none, autoNotApplicable: true, label: 'Not applicable', tone: 'grey' };
    const c = b.certificates.find((x) => x.kind === def.kind);
    if (!c) return { ...none, label: 'Missing', tone: 'attention' };
    const exp = c.expires_on ? expiryState(c.expires_on) : { label: c.file_path ? 'Uploaded' : 'No file yet', tone: (c.file_path ? 'teal' : 'attention') as ExpiryState['tone'] };
    return { ...none, ...exp, filePath: c.file_path, validUntil: c.expires_on };
  }
  const d = b.hmoDocs.find((x) => x.kind === def.kind);
  if (d?.not_applicable) return { ...none, notApplicable: true, label: 'Not applicable', tone: 'grey' };
  if (!d?.file_path) return { ...none, label: 'Missing', tone: 'attention' };
  return { ...none, ...(d.valid_until ? expiryState(d.valid_until) : { label: 'Uploaded', tone: 'teal' as const }), filePath: d.file_path, validUntil: d.valid_until };
}

function DocRow({ def, bundle, org, onChanged }: { def: DocDef; bundle: PropertyBundle; org: MyOrg; onChanged: () => void }) {
  const st = statusFor(def, bundle);
  const [open, setOpen] = useState(false);
  const [validUntil, setValidUntil] = useState(isoToUk(st.validUntil));
  const [na, setNa] = useState(st.notApplicable);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const propertyId = bundle.property.id;

  async function save(filePath?: string) {
    if (validUntil && !ukToIso(validUntil)) {
      setError('Use a real date, e.g. 31/12/2027.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (def.source === 'cert') {
        await upsertCertificate(org.id, propertyId, def.kind, {
          expires_on: ukToIso(validUntil),
          ...(filePath ? { file_path: filePath } : {}),
        });
      } else if (def.source === 'hmo') {
        await upsertHmoDoc(propertyId, def.kind, {
          not_applicable: filePath ? false : na,
          valid_until: ukToIso(validUntil),
          ...(filePath ? { file_path: filePath } : na ? { file_path: null } : {}),
        });
      }
      setOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error && /^(Only photos|That file)/.test(e.message) ? e.message : friendlyError(e, 'We could not save this document.'));
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (def.source === 'co') return;
    const file = await chooseFile();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const path = await uploadPropertyFile(org.id, propertyId, def.source === 'cert' ? 'certificates' : 'hmo', def.key, file);
      setBusy(false);
      await save(path);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error && /^(Only photos|That file)/.test(e.message) ? e.message : friendlyError(e, 'The upload did not work. Try again.'));
    }
  }

  async function view() {
    if (!st.filePath) return;
    try {
      await openExternal(await viewLink(st.filePath));
    } catch (e) {
      Alert.alert('Can’t open the file', friendlyError(e));
    }
  }

  return (
    <Card animate={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyBold">{def.label}</AppText>
          {'hint' in def && def.hint ? <AppText variant="small">{def.hint}</AppText> : null}
        </View>
        <Chip label={st.label} tone={st.tone} />
      </View>
      {error ? <Banner text={error} /> : null}

      {def.source === 'co' ? (
        <Button label="Update CO alarms" kind="secondary" onPress={() => router.push({ pathname: '/property/edit', params: { id: propertyId, section: 'alarms' } })} />
      ) : st.autoNotApplicable ? null : open ? (
        <View>
          {!na ? <DateField label="Valid until (optional)" value={validUntil} onChange={setValidUntil} showError /> : null}
          {def.source === 'hmo' ? <Checkbox checked={na} onChange={setNa} label="Not applicable to this property" /> : null}
          {!na ? <Button label={st.filePath ? 'Replace file' : 'Upload photo or PDF'} icon="cloud-upload-outline" onPress={() => void upload()} loading={busy} /> : null}
          <Button label="Save" kind="secondary" onPress={() => void save()} loading={busy} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label={st.filePath || st.notApplicable ? 'Update' : 'Add'} kind="secondary" onPress={() => setOpen(true)} style={{ flex: 1 }} />
          {st.filePath ? <Button label="View" kind="secondary" icon="eye-outline" onPress={() => void view()} style={{ flex: 1 }} /> : null}
        </View>
      )}
    </Card>
  );
}

/** Certificates for every property; the extra council documents only for HMOs. */
export function DocumentsList({ bundle, org, onChanged, hmoMode }: { bundle: PropertyBundle; org: MyOrg; onChanged: () => void; hmoMode: boolean }) {
  const defs = DOCS.filter((d) => hmoMode || !d.hmoOnly);
  const missing = defs.filter((d) => statusFor(d, bundle).tone === 'attention').length;
  return (
    <>
      {missing > 0 ? (
        <Banner tone="attention" text={`${missing} ${missing === 1 ? 'item needs' : 'items need'} attention. We show gaps honestly. You remain responsible for your ${hmoMode ? 'licence' : 'safety checks'}.`} />
      ) : (
        <Banner tone="tint" text="Everything recorded is in date. You remain responsible for keeping it that way." />
      )}
      {defs.map((d) => (
        <DocRow key={d.key} def={d} bundle={bundle} org={org} onChanged={onChanged} />
      ))}
    </>
  );
}
