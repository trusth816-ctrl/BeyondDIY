/**
 * Tenancies, invite codes and tenant preferences.
 * The database decides who may do what (landlords and assigned managers only).
 */
import { supabase } from '@/lib/supabase';

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export type InviteState =
  | { kind: 'joined' }
  | { kind: 'active'; expiresAt: string }
  | { kind: 'expired' }
  | { kind: 'none' };

export type TenancyRow = {
  id: string;
  propertyId: string;
  roomId: string | null;
  roomName: string | null;
  tenantName: string | null;
  householdLabel: string;
  occupants: number;
  startDate: string;
  endDate: string | null;
  status: 'awaiting_tenant' | 'active' | 'ended';
  invite: InviteState;
  bestVisitTimes: string | null;
  hasPets: boolean;
  petDetails: string | null;
  photoConsent: boolean;
  safeNotes: string | null;
};

type RawInvite = { expires_at: string; used_at: string | null; revoked_at: string | null; created_at: string };

function inviteState(status: TenancyRow['status'], invites: RawInvite[]): InviteState {
  if (status === 'active') return { kind: 'joined' };
  const live = invites
    .filter((i) => !i.used_at && !i.revoked_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!live) return { kind: 'none' };
  return Date.parse(live.expires_at) > Date.now() ? { kind: 'active', expiresAt: live.expires_at } : { kind: 'expired' };
}

const SELECT =
  'id, property_id, room_id, household_label, occupants, start_date, end_date, status, ' +
  'rooms(name), profiles!tenancies_tenant_profile_id_fkey(full_name), ' +
  'tenant_invites(expires_at, used_at, revoked_at, created_at), ' +
  'tenant_preferences(best_visit_times, has_pets, pet_details, consent_contact), ' +
  'tenancy_safe_access_notes(notes)';

function mapRow(t: Record<string, unknown>): TenancyRow {
  const prefs = one(t.tenant_preferences as { best_visit_times: string | null; has_pets: boolean; pet_details: string | null; consent_contact: boolean } | null);
  const notes = one(t.tenancy_safe_access_notes as { notes: string } | null);
  const status = t.status as TenancyRow['status'];
  return {
    id: t.id as string,
    propertyId: t.property_id as string,
    roomId: (t.room_id as string | null) ?? null,
    roomName: one(t.rooms as { name: string } | null)?.name ?? null,
    tenantName: one(t.profiles as { full_name: string } | null)?.full_name ?? null,
    householdLabel: t.household_label as string,
    occupants: t.occupants as number,
    startDate: t.start_date as string,
    endDate: (t.end_date as string | null) ?? null,
    status,
    invite: inviteState(status, (t.tenant_invites ?? []) as RawInvite[]),
    bestVisitTimes: prefs?.best_visit_times ?? null,
    hasPets: prefs?.has_pets ?? false,
    petDetails: prefs?.pet_details ?? null,
    photoConsent: prefs?.consent_contact ?? false,
    safeNotes: notes?.notes ?? null,
  };
}

/** Current tenancies (and pending invites) for a property. */
export async function loadTenancies(propertyId: string): Promise<TenancyRow[]> {
  const { data, error } = await supabase
    .from('tenancies')
    .select(SELECT)
    .eq('property_id', propertyId)
    .neq('status', 'ended')
    .order('start_date');
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapRow);
}

export async function loadTenancy(id: string): Promise<TenancyRow | null> {
  const { data, error } = await supabase.from('tenancies').select(SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? mapRow(data as unknown as Record<string, unknown>) : null;
}

export async function createTenancy(input: {
  propertyId: string;
  roomId: string | null;
  householdLabel: string;
  occupants: number;
  startDate: string;
  endDate: string | null;
}): Promise<string> {
  const { data, error } = await supabase
    .from('tenancies')
    .insert({
      property_id: input.propertyId,
      room_id: input.roomId,
      household_label: input.householdLabel,
      occupants: input.occupants,
      start_date: input.startDate,
      end_date: input.endDate,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function updateTenancy(id: string, values: { household_label?: string; occupants?: number; end_date?: string | null }): Promise<void> {
  const { error } = await supabase.from('tenancies').update(values).eq('id', id);
  if (error) throw error;
}

/** Ends a tenancy (removes the tenant, or cancels an invite). Unused codes stop working at once. */
export async function endTenancy(id: string): Promise<void> {
  const { error } = await supabase.from('tenancies').update({ status: 'ended' }).eq('id', id);
  if (error) throw error;
}

export async function saveSafeNotes(tenancyId: string, notes: string | null): Promise<void> {
  if (!notes) {
    const { error } = await supabase.from('tenancy_safe_access_notes').delete().eq('tenancy_id', tenancyId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('tenancy_safe_access_notes').upsert({ tenancy_id: tenancyId, notes }, { onConflict: 'tenancy_id' });
  if (error) throw error;
}

/** Makes a new 8-character code (older unused codes stop working). Shown once. */
export async function createInvite(tenancyId: string): Promise<{ code: string; expiresAt: string }> {
  const { data, error } = await supabase.rpc('create_tenant_invite', { p_tenancy_id: tenancyId });
  if (error) throw error;
  const row = one(data as { code: string; expires_at: string }[] | null);
  if (!row) throw new Error('No code returned');
  return { code: row.code, expiresAt: row.expires_at };
}

export async function petsConflicts(propertyId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('pets_rule_conflicts', { p_property_id: propertyId });
  if (error) return [];
  return ((data ?? []) as { tenancy_id: string }[]).map((r) => r.tenancy_id);
}

// ---------------------------------------------------------------- Tenant side
export type MyPreferences = {
  tenancyId: string;
  bestVisitTimes: string[];
  hasPets: boolean;
  petDetails: string | null;
  photoConsent: boolean;
  privacyAccepted: boolean;
};

export async function loadMyPreferences(tenancyId: string): Promise<MyPreferences> {
  const { data, error } = await supabase
    .from('tenant_preferences')
    .select('best_visit_times, has_pets, pet_details, consent_contact, privacy_notice_version')
    .eq('tenancy_id', tenancyId)
    .maybeSingle();
  if (error) throw error;
  return {
    tenancyId,
    bestVisitTimes: (data?.best_visit_times as string | null)?.split(',').map((s) => s.trim()).filter(Boolean) ?? [],
    hasPets: (data?.has_pets as boolean | undefined) ?? false,
    petDetails: (data?.pet_details as string | null | undefined) ?? null,
    photoConsent: (data?.consent_contact as boolean | undefined) ?? false,
    privacyAccepted: !!data?.privacy_notice_version,
  };
}

export async function saveMyPreferences(p: {
  tenancyId: string;
  times: string[];
  hasPets: boolean;
  petDetails: string | null;
  photoConsent: boolean;
  privacyVersion: string;
}): Promise<void> {
  const values = {
    best_visit_times: p.times.length ? p.times.join(', ') : null,
    has_pets: p.hasPets,
    pet_details: p.hasPets ? p.petDetails : null,
    consent_contact: p.photoConsent,
    privacy_notice_version: p.privacyVersion,
    consented_at: new Date().toISOString(),
  };
  // Update first, then insert if there was no row yet. (An "upsert" would need
  // permission to change tenancy_id, which tenants deliberately don't have.)
  const upd = await supabase.from('tenant_preferences').update(values).eq('tenancy_id', p.tenancyId).select('tenancy_id');
  if (upd.error) throw upd.error;
  if ((upd.data ?? []).length > 0) return;
  const { error } = await supabase.from('tenant_preferences').insert({ tenancy_id: p.tenancyId, ...values });
  if (error) throw error;
}

/** The message a landlord shares with the new tenant. */
export function inviteMessage(code: string, address: string, expiresAt: string): string {
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`;
  const date = new Date(expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `You're invited to join ${address} on Beyond DIY. Get the app, tap "Have an invite code from your landlord?" and enter ${pretty}. The code works once and expires on ${date}.`;
}
