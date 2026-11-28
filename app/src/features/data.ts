/**
 * Data loaders used by the Part 1 screens. Every query runs as the signed-in
 * person, so the database rules decide exactly what comes back.
 */
import { supabase } from '@/lib/supabase';

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

const DONE_JOB_STATUSES = ['closed', 'settled_by_dispute_rule', 'cancelled'];

export type PropertyRow = {
  id: string;
  nickname: string | null;
  address_line1: string;
  town: string;
  postcode: string;
  property_type: string;
  letting_mode: 'whole_property' | 'by_room';
  property_use: 'residential' | 'commercial' | 'mixed';
  declared_hmo: boolean;
  openIssues: number;
  tenants: number;
};

export async function loadProperties(): Promise<PropertyRow[]> {
  const { data, error } = await supabase
    .from('properties')
    .select('id, nickname, address_line1, town, postcode, property_type, letting_mode, property_use, declared_hmo, issues(status, jobs(status)), tenancies(status)')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((p) => {
    const issues = (p.issues ?? []) as unknown as { status: string; jobs: { status: string } | { status: string }[] | null }[];
    const tenancies = (p.tenancies ?? []) as { status: string }[];
    return {
      id: p.id as string,
      nickname: p.nickname as string | null,
      address_line1: p.address_line1 as string,
      town: p.town as string,
      postcode: p.postcode as string,
      property_type: p.property_type as string,
      letting_mode: p.letting_mode as PropertyRow['letting_mode'],
      property_use: p.property_use as PropertyRow['property_use'],
      declared_hmo: p.declared_hmo as boolean,
      // Open = waiting for approval, or approved with the job not finished yet.
      openIssues: issues.filter((i) => {
        if (i.status === 'awaiting_approval') return true;
        if (i.status !== 'approved') return false;
        const job = one(i.jobs);
        return !job || !DONE_JOB_STATUSES.includes(job.status);
      }).length,
      tenants: tenancies.filter((t) => t.status === 'active').length,
    };
  });
}

export type IssueRow = {
  id: string;
  description: string;
  category: string;
  status: 'awaiting_approval' | 'approved' | 'declined' | 'cancelled';
  is_emergency: boolean;
  is_urgent: boolean;
  created_at: string;
  address: string | null;
  jobCode: string | null;
  jobStatus: string | null;
};

export async function loadIssues(): Promise<IssueRow[]> {
  const { data, error } = await supabase
    .from('issues')
    .select('id, description, status, is_emergency, is_urgent, created_at, issue_categories(label), properties(address_line1), jobs(job_code, status)')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((i) => {
    const cat = one(i.issue_categories as { label: string } | { label: string }[] | null);
    const prop = one(i.properties as { address_line1: string } | { address_line1: string }[] | null);
    const job = one(i.jobs as { job_code: string; status: string } | { job_code: string; status: string }[] | null);
    return {
      id: i.id as string,
      description: i.description as string,
      category: cat?.label ?? 'Other',
      status: i.status as IssueRow['status'],
      is_emergency: i.is_emergency as boolean,
      is_urgent: i.is_urgent as boolean,
      created_at: i.created_at as string,
      address: prop?.address_line1 ?? null,
      jobCode: job?.job_code ?? null,
      jobStatus: job?.status ?? null,
    };
  });
}

export type ManagerLinkRow = { id: string; name: string; status: string; email: string | null; properties: number };

export async function loadManagers(): Promise<ManagerLinkRow[]> {
  const { data, error } = await supabase
    .from('manager_links')
    .select('id, status, invited_email, profiles!manager_links_manager_profile_id_fkey(full_name), manager_property_assignments(property_id)')
    .in('status', ['invited', 'requested', 'active'])
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((l) => {
    const p = one(l.profiles as { full_name: string } | { full_name: string }[] | null);
    return {
      id: l.id as string,
      name: p?.full_name ?? (l.invited_email as string | null) ?? 'Invited manager',
      status: l.status as string,
      email: l.invited_email as string | null,
      properties: ((l.manager_property_assignments ?? []) as unknown[]).length,
    };
  });
}

export type LandlordRow = { id: string; name: string; properties: number };

/** For managers: the landlords they work for, and how many properties each assigned. */
export async function loadMyLandlords(): Promise<LandlordRow[]> {
  const { data: orgs, error } = await supabase.from('organisations').select('id, name').order('name');
  if (error) throw error;
  const { data: props, error: pErr } = await supabase.from('properties').select('id, organisation_id');
  if (pErr) throw pErr;
  return (orgs ?? []).map((o) => ({
    id: o.id as string,
    name: o.name as string,
    properties: (props ?? []).filter((p) => p.organisation_id === o.id).length,
  }));
}

export type JobOfferRow = {
  offer_id: string;
  job_code: string;
  category: string;
  description: string;
  area: string;
  distance_km: number;
  is_emergency: boolean;
  expires_at: string;
};

export async function loadJobOffers(): Promise<JobOfferRow[]> {
  const { data, error } = await supabase.rpc('my_job_offers');
  if (error) throw error;
  return (data ?? []) as JobOfferRow[];
}

export type MyJobRow = { id: string; job_code: string; status: string; category: string; created_at: string };

export async function loadMyJobs(): Promise<MyJobRow[]> {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, job_code, status, created_at, issues(issue_categories(label))')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((j) => {
    const issue = one(j.issues as { issue_categories: unknown } | { issue_categories: unknown }[] | null);
    const cat = one(issue?.issue_categories as { label: string } | { label: string }[] | null);
    return {
      id: j.id as string,
      job_code: j.job_code as string,
      status: j.status as string,
      category: cat?.label ?? 'Job',
      created_at: j.created_at as string,
    };
  });
}

export type VerificationSummary = { status: string; businessName: string | null; credentials: { kind: string; status: string; expires_on: string | null }[] };

export async function loadVerification(userId: string): Promise<VerificationSummary> {
  const [{ data: v }, { data: biz }, { data: creds }] = await Promise.all([
    supabase.from('account_verifications').select('status').eq('profile_id', userId).maybeSingle(),
    supabase.from('trade_businesses').select('trading_name').eq('owner_profile_id', userId).maybeSingle(),
    supabase.from('business_credentials').select('kind, status, expires_on').order('kind'),
  ]);
  return {
    status: (v?.status as string | undefined) ?? 'pending',
    businessName: (biz?.trading_name as string | undefined) ?? null,
    credentials: (creds ?? []) as VerificationSummary['credentials'],
  };
}

export type WorkerRow = { id: string; email: string; status: string; name: string | null; verified: boolean };

export async function loadWorkers(): Promise<WorkerRow[]> {
  const { data, error } = await supabase
    .from('worker_links')
    .select('id, invited_email, status, profiles!worker_links_worker_profile_id_fkey(full_name)')
    .in('status', ['invited', 'active'])
    .order('created_at');
  if (error) throw error;
  return (data ?? []).map((w) => {
    const p = one(w.profiles as { full_name: string } | { full_name: string }[] | null);
    return { id: w.id as string, email: w.invited_email as string, status: w.status as string, name: p?.full_name ?? null, verified: false };
  });
}

export type TenantHome = {
  tenancyId: string;
  propertyId: string;
  roomId: string | null;
  address: string;
  town: string;
  roomName: string | null;
  startDate: string;
  petsAllowed: boolean;
  petsConditions: string | null;
};

/** The signed-in tenant's current home, or null if they have not joined one yet. */
export async function loadTenantHome(): Promise<TenantHome | null> {
  const { data, error } = await supabase
    .from('tenancies')
    .select('id, property_id, room_id, start_date, status, rooms(name), properties(address_line1, town, pets_allowed, pets_conditions)')
    .eq('status', 'active')
    .order('start_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  type HomeProp = { address_line1: string; town: string; pets_allowed: boolean; pets_conditions: string | null };
  const prop = one(data.properties as unknown as HomeProp | HomeProp[] | null);
  const room = one(data.rooms as unknown as { name: string } | { name: string }[] | null);
  return {
    tenancyId: data.id as string,
    propertyId: data.property_id as string,
    roomId: (data.room_id as string | null) ?? null,
    address: prop?.address_line1 ?? 'Your home',
    town: prop?.town ?? '',
    roomName: room?.name ?? null,
    startDate: data.start_date as string,
    petsAllowed: prop?.pets_allowed ?? false,
    petsConditions: prop?.pets_conditions ?? null,
  };
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
