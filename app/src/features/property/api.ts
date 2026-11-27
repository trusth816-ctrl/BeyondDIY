/**
 * Property data for the wizard, the property page and the edit screens.
 * Every call runs as the signed-in person; the database rules decide what is allowed.
 */
import { File } from 'expo-file-system';

import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------- Types
export type PropertyType = 'house' | 'flat' | 'bungalow' | 'maisonette' | 'other';
export type PropertyUse = 'residential' | 'commercial' | 'mixed';
export type HeatingFuel = 'oil' | 'mains_gas' | 'lpg' | 'electric' | 'heat_pump' | 'solid_fuel' | 'other' | 'none';
export type AlarmKind = 'smoke' | 'heat' | 'carbon_monoxide';
export type AlarmPower = 'mains_with_backup' | 'sealed_battery' | 'replaceable_battery' | 'other';
export type CertificateKind = 'gas_safety_record' | 'eicr' | 'landlord_registration' | 'hmo_licence' | 'epc' | 'fire_alarm_certificate' | 'other';
export type HmoDocKind =
  | 'emergency_lighting'
  | 'portable_appliance_test'
  | 'chimney_flue_declaration'
  | 'fire_risk_assessment'
  | 'evacuation_plan'
  | 'funding_letter'
  | 'antisocial_behaviour_plan'
  | 'proof_of_ownership';

export type Property = {
  id: string;
  organisation_id: string;
  nickname: string | null;
  address_line1: string;
  address_line2: string | null;
  town: string;
  postcode: string;
  property_type: PropertyType;
  letting_mode: 'whole_property' | 'by_room';
  property_use: PropertyUse;
  heating_fuel: HeatingFuel;
  has_gas_supply: boolean;
  has_solid_fuel_appliance: boolean;
  oil_tank_location: string | null;
  oil_tank_bunded: boolean | null;
  oil_tank_last_serviced_on: string | null;
  stopcock_location: string | null;
  fuse_board_location: string | null;
  out_of_hours_contact_name: string | null;
  out_of_hours_contact_phone: string | null;
  pets_allowed: boolean;
  pets_conditions: string | null;
  declared_hmo: boolean;
  bedrooms: number | null;
};

export type Room = { id: string; name: string; floor_label: string | null; size_sqm: number | null; occupant: string | null; occupied: boolean };
export type Alarm = { id: string; kind: AlarmKind; location_label: string; power: AlarmPower; interlinked: boolean; expires_on: string | null; last_tested_on: string | null };
export type FireSystem = { grade: 'A' | 'B' | 'C' | 'D'; category: string | null; certificate_expires_on: string | null } | null;
export type Certificate = { id: string; kind: CertificateKind; reference: string | null; expires_on: string | null; file_path: string | null };
export type HmoDetails = {
  licence_number: string | null;
  licence_expires_on: string | null;
  licence_holders: string | null;
  managing_agent_name: string | null;
  max_occupants: number | null;
  shared_kitchens: number | null;
  shared_bathrooms: number | null;
  planning_reference: string | null;
  council_district: string | null;
} | null;
export type HmoDoc = { kind: HmoDocKind; not_applicable: boolean; valid_until: string | null; file_path: string | null };

export type PropertyBundle = {
  property: Property;
  rooms: Room[];
  alarms: Alarm[];
  fire: FireSystem;
  certificates: Certificate[];
  hmo: HmoDetails;
  hmoDocs: HmoDoc[];
  accessNotes: string | null;
  hmoCheck: { occupants: number; households: number; may_need_hmo_licence: boolean } | null;
};

export type MyOrg = { id: string; kind: 'landlord' | 'homeowner'; owner_type: 'individual' | 'company' | 'trust' | 'other'; isLead: boolean };

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

// ---------------------------------------------------------------- Organisation
export async function loadMyOrg(): Promise<MyOrg | null> {
  const { data, error } = await supabase
    .from('organisation_members')
    .select('organisation_id, is_lead, organisations(id, kind, owner_type)')
    .order('is_lead', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const org = one(data.organisations as unknown as { id: string; kind: MyOrg['kind']; owner_type: MyOrg['owner_type'] } | null);
  if (!org) return null;
  return { id: org.id, kind: org.kind, owner_type: org.owner_type, isLead: data.is_lead as boolean };
}

export async function setOwnerType(orgId: string, ownerType: MyOrg['owner_type']): Promise<void> {
  const { error } = await supabase.from('organisations').update({ owner_type: ownerType }).eq('id', orgId);
  if (error) throw error;
}

export async function loadRegistration(orgId: string): Promise<Certificate | null> {
  const { data, error } = await supabase
    .from('certificates')
    .select('id, kind, reference, expires_on, file_path')
    .eq('organisation_id', orgId)
    .eq('kind', 'landlord_registration')
    .maybeSingle();
  if (error) throw error;
  return (data as Certificate | null) ?? null;
}

// ---------------------------------------------------------------- Properties
export type PropertyInput = Partial<Omit<Property, 'id' | 'organisation_id'>>;

export async function createProperty(orgId: string, input: PropertyInput): Promise<string> {
  const { data, error } = await supabase
    .from('properties')
    .insert({ organisation_id: orgId, ...input })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function updateProperty(id: string, input: PropertyInput): Promise<void> {
  const { error } = await supabase.from('properties').update(input).eq('id', id);
  if (error) throw error;
}

export async function saveAccessNotes(propertyId: string, notes: string | null): Promise<void> {
  if (!notes) {
    const { error } = await supabase.from('property_access_notes').delete().eq('property_id', propertyId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('property_access_notes').upsert({ property_id: propertyId, notes }, { onConflict: 'property_id' });
  if (error) throw error;
}

export async function loadPropertyBundle(id: string): Promise<PropertyBundle | null> {
  const { data: p, error } = await supabase.from('properties').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!p) return null;
  const property = p as Property;

  const [rooms, alarms, fire, certs, hmo, docs, notes] = await Promise.all([
    supabase.from('rooms').select('id, name, floor_label, size_sqm, tenancies(status, profiles!tenancies_tenant_profile_id_fkey(full_name))').eq('property_id', id).is('deleted_at', null).order('name'),
    supabase.from('property_alarms').select('id, kind, location_label, power, interlinked, expires_on, last_tested_on').eq('property_id', id).order('kind'),
    supabase.from('property_fire_systems').select('grade, category, certificate_expires_on').eq('property_id', id).maybeSingle(),
    supabase.from('certificates').select('id, kind, reference, expires_on, file_path').eq('property_id', id),
    supabase.from('property_hmo_details').select('*').eq('property_id', id).maybeSingle(),
    supabase.from('hmo_documents').select('kind, not_applicable, valid_until, file_path').eq('property_id', id),
    supabase.from('property_access_notes').select('notes').eq('property_id', id).maybeSingle(),
  ]);
  for (const r of [rooms, alarms, fire, certs, hmo, docs, notes]) if (r.error) throw r.error;

  let hmoCheck: PropertyBundle['hmoCheck'] = null;
  const check = await supabase.rpc('property_hmo_check', { p_property_id: id });
  if (!check.error) hmoCheck = one(check.data as PropertyBundle['hmoCheck'][] | null) ?? null;

  return {
    property,
    rooms: (rooms.data ?? []).map((r) => {
      const ts = (r.tenancies ?? []) as unknown as { status: string; profiles: { full_name: string } | { full_name: string }[] | null }[];
      const current = ts.find((t) => t.status !== 'ended');
      const name = current ? one(current.profiles)?.full_name ?? null : null;
      return {
        id: r.id as string,
        name: r.name as string,
        floor_label: r.floor_label as string | null,
        size_sqm: r.size_sqm as number | null,
        occupant: name,
        occupied: current?.status === 'active',
      };
    }),
    alarms: (alarms.data ?? []) as Alarm[],
    fire: (fire.data as FireSystem) ?? null,
    certificates: (certs.data ?? []) as Certificate[],
    hmo: (hmo.data as HmoDetails) ?? null,
    hmoDocs: (docs.data ?? []) as HmoDoc[],
    accessNotes: (notes.data?.notes as string | undefined) ?? null,
    hmoCheck,
  };
}

// ---------------------------------------------------------------- Rooms
export async function ensureRooms(propertyId: string, count: number): Promise<void> {
  const { count: existing, error } = await supabase.from('rooms').select('id', { count: 'exact', head: true }).eq('property_id', propertyId);
  if (error) throw error;
  if ((existing ?? 0) > 0 || count < 1) return;
  const rows = Array.from({ length: Math.min(count, 30) }, (_, i) => ({ property_id: propertyId, name: `Room ${i + 1}` }));
  const { error: insErr } = await supabase.from('rooms').insert(rows);
  if (insErr) throw insErr;
}

export async function addRoom(propertyId: string, name: string, floor: string | null, size: number | null): Promise<void> {
  const { error } = await supabase.from('rooms').insert({ property_id: propertyId, name, floor_label: floor, size_sqm: size });
  if (error) throw error;
}

// ---------------------------------------------------------------- Alarms
export type AlarmInput = Omit<Alarm, 'id'> & { installed_on?: string | null };

/** Replaces one group of alarms (smoke/heat, or carbon monoxide) with the new list. */
export async function replaceAlarms(propertyId: string, group: 'smoke_heat' | 'co', rows: AlarmInput[]): Promise<void> {
  const kinds: AlarmKind[] = group === 'co' ? ['carbon_monoxide'] : ['smoke', 'heat'];
  const { error: delErr } = await supabase.from('property_alarms').delete().eq('property_id', propertyId).in('kind', kinds);
  if (delErr) throw delErr;
  if (rows.length === 0) return;
  const { error } = await supabase.from('property_alarms').insert(rows.map((r) => ({ property_id: propertyId, ...r })));
  if (error) throw error;
}

export async function saveFireSystem(propertyId: string, fire: FireSystem): Promise<void> {
  if (!fire) {
    const { error } = await supabase.from('property_fire_systems').delete().eq('property_id', propertyId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('property_fire_systems').upsert({ property_id: propertyId, ...fire }, { onConflict: 'property_id' });
  if (error) throw error;
}

// ---------------------------------------------------------------- HMO
export async function saveHmoDetails(propertyId: string, details: NonNullable<HmoDetails>): Promise<void> {
  const { error } = await supabase.from('property_hmo_details').upsert({ property_id: propertyId, ...details }, { onConflict: 'property_id' });
  if (error) throw error;
}

export async function upsertHmoDoc(propertyId: string, kind: HmoDocKind, values: Partial<Omit<HmoDoc, 'kind'>>): Promise<void> {
  const { data: existing, error } = await supabase.from('hmo_documents').select('id').eq('property_id', propertyId).eq('kind', kind).maybeSingle();
  if (error) throw error;
  const res = existing
    ? await supabase.from('hmo_documents').update(values).eq('id', existing.id)
    : await supabase.from('hmo_documents').insert({ property_id: propertyId, kind, ...values });
  if (res.error) throw res.error;
}

// ---------------------------------------------------------------- Certificates
export async function upsertCertificate(
  orgId: string,
  propertyId: string | null,
  kind: CertificateKind,
  values: { reference?: string | null; expires_on?: string | null; file_path?: string | null; issued_by_name?: string | null },
): Promise<void> {
  let q = supabase.from('certificates').select('id').eq('organisation_id', orgId).eq('kind', kind);
  q = propertyId ? q.eq('property_id', propertyId) : q.is('property_id', null);
  const { data: existing, error } = await q.maybeSingle();
  if (error) throw error;
  const res = existing
    ? await supabase.from('certificates').update(values).eq('id', existing.id)
    : await supabase.from('certificates').insert({ organisation_id: orgId, property_id: propertyId, kind, ...values });
  if (res.error) throw res.error;
}

// ---------------------------------------------------------------- Files
export type PickedFile = { uri: string; mimeType: string; name: string; size?: number | null };

const ALLOWED = ['image/jpeg', 'image/png', 'image/heic', 'application/pdf'];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Uploads to the private "property-documents" bucket, always inside this
 * property's folder: {organisation_id}/{property_id}/{folder}/{name}.
 */
export async function uploadPropertyFile(orgId: string, propertyId: string | null, folder: string, base: string, file: PickedFile): Promise<string> {
  const mime = file.mimeType === 'image/jpg' ? 'image/jpeg' : file.mimeType;
  if (!ALLOWED.includes(mime)) throw new Error('Only photos (JPEG, PNG, HEIC) and PDFs can be uploaded.');
  if (file.size && file.size > MAX_FILE_BYTES) throw new Error('That file is over 10 MB. Try a smaller photo or PDF.');
  const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : mime === 'image/heic' ? 'heic' : 'jpg';
  const safeBase = base.replace(/[^a-z0-9_-]/gi, '_').slice(0, 40);
  const path = `${orgId}/${propertyId ? `${propertyId}/` : ''}${folder}/${safeBase}-${Date.now()}.${ext}`;
  const bytes = await new File(file.uri).arrayBuffer();
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error('That file is over 10 MB. Try a smaller photo or PDF.');
  const { error } = await supabase.storage.from('property-documents').upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw error;
  return path;
}

/** A link to view a private file, valid for 60 seconds. */
export async function viewLink(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('property-documents').createSignedUrl(path, 60);
  if (error || !data) throw error ?? new Error('No link');
  return data.signedUrl;
}
