/**
 * Managers and landlords (Part 10).
 * Every call runs as the signed-in person; the database decides what is allowed
 * (only the lead owner adds or removes managers, managers can't give themselves
 * properties, and so on). These functions only shape the data for the screens.
 */
import { supabase } from '@/lib/supabase';

export type LinkStatus = 'invited' | 'requested' | 'active';

export type OrgManager = {
  linkId: string;
  organisationId: string;
  name: string;
  email: string | null;
  status: LinkStatus;
  initiatedBy: 'landlord' | 'manager';
  propertyIds: string[];
  tenants: number;
};

export type ManagerLandlord = { linkId: string; organisationId: string; name: string; status: 'requested' | 'active'; properties: number };

export type PropertyOption = { id: string; label: string; detail: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function validEmail(email: string): boolean {
  return EMAIL.test(email.trim()) && email.trim().length <= 254;
}

/** Owners: managers, invites and requests for their account. */
export async function loadOrgManagers(): Promise<OrgManager[]> {
  const { data, error } = await supabase.rpc('org_managers');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    linkId: r.link_id as string,
    organisationId: r.organisation_id as string,
    name: r.name as string,
    email: (r.email as string | null) ?? null,
    status: r.status as LinkStatus,
    initiatedBy: r.initiated_by as 'landlord' | 'manager',
    propertyIds: (r.property_ids as string[] | null) ?? [],
    tenants: Number(r.tenants ?? 0),
  }));
}

/** Managers: the landlords they work for, or have asked to. */
export async function loadManagerLandlords(): Promise<ManagerLandlord[]> {
  const { data, error } = await supabase.rpc('manager_landlords');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    linkId: r.link_id as string,
    organisationId: r.organisation_id as string,
    name: r.landlord_name as string,
    status: r.status as 'requested' | 'active',
    properties: Number(r.properties ?? 0),
  }));
}

/** Properties of one organisation that this person can see (owners: all; managers: only theirs). */
export async function loadPropertyOptions(organisationId: string): Promise<PropertyOption[]> {
  const { data, error } = await supabase
    .from('properties')
    .select('id, nickname, address_line1, town, postcode')
    .eq('organisation_id', organisationId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((p) => ({
    id: p.id as string,
    label: (p.nickname as string | null) ?? (p.address_line1 as string),
    detail: `${p.address_line1 as string}, ${p.town as string} ${p.postcode as string}`,
  }));
}

export async function inviteManager(organisationId: string, email: string, propertyIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('invite_manager_with_properties', {
    p_organisation_id: organisationId,
    p_email: email.trim().toLowerCase(),
    p_property_ids: propertyIds,
  });
  if (error) throw error;
  return data as string;
}

export async function approveRequest(linkId: string, propertyIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('approve_manager_request', { p_link_id: linkId, p_property_ids: propertyIds });
  if (error) throw error;
}

export async function declineRequest(linkId: string): Promise<void> {
  const { error } = await supabase.rpc('decide_manager_request', { p_link_id: linkId, p_approve: false });
  if (error) throw error;
}

export async function setManagerProperties(linkId: string, propertyIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('set_manager_properties', { p_link_id: linkId, p_property_ids: propertyIds });
  if (error) throw error;
}

/** Removes an active manager, or cancels an invite. */
export async function removeManager(linkId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_manager', { p_link_id: linkId });
  if (error) throw error;
}

/** Managers: ask a landlord to add them, by the landlord's email. */
export async function requestLandlord(landlordEmail: string): Promise<void> {
  const { error } = await supabase.rpc('request_manager_link', { p_landlord_email: landlordEmail.trim().toLowerCase() });
  if (error) throw error;
}

/** Managers: stop working for a landlord, or withdraw a request. */
export async function leaveLandlord(linkId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_landlord', { p_link_id: linkId });
  if (error) throw error;
}

/** Who manages one property (shown on the property page). */
export async function loadPropertyManagers(propertyId: string): Promise<{ linkId: string; name: string }[]> {
  const { data, error } = await supabase.rpc('property_managers', { p_property_id: propertyId });
  if (error) throw error;
  return ((data ?? []) as { link_id: string; name: string }[]).map((r) => ({ linkId: r.link_id, name: r.name }));
}

/** "Sinead H." style short name for lists. */
export function shortName(full: string): string {
  if (full.includes('@')) return full;
  const parts = full.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}
