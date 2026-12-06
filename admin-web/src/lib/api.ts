/**
 * Every call goes to a database function that checks the staff role (and two-factor once
 * staff_mfa_required is on). The dashboard never reads tables directly, except the public
 * discounts list. Field names match the database (snake_case).
 */
import { supabase } from './supabase';

export async function rpc<T = Record<string, unknown>>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw error;
  return data as T;
}

export type Role = 'super_admin' | 'admin' | 'support';
export type StaffMe = { role: Role; full_name: string; mfa_required: boolean; mfa_done: boolean };

export type Overview = {
  open_concerns: number; urgent_concerns: number; paused_now: number; appeals_open: number;
  verifications_waiting: number; credentials_expiring: number; emergencies_open: number;
  jobs_today: number; avg_minutes_to_accept: number | null;
};

export type ConcernRow = {
  id: string; category: string; priority: 'urgent' | 'normal'; status: 'open' | 'investigating' | 'resolved'; paused: boolean;
  job_code: string | null; reporter_name: string | null; subject_name: string | null; assigned_name: string | null; created_at: string;
};

export type ConcernDetail = {
  id: string; category: string; felt_unsafe: boolean; priority: string; status: string; paused: boolean; details: string;
  files: string[]; outcome: string | null; outcome_note: string | null; created_at: string; resolved_at: string | null;
  job_id: string | null; job_code: string | null; reporter_name: string | null; subject_business_id: string | null;
  subject_business: string | null; subject_worker: string | null; assigned_name: string | null;
  notes: { at: string; by: string | null; body: string }[]; active_pause_id: string | null; reporter_false_reports: number;
};

export type SuspensionRow = {
  id: string; kind: string; source: 'auto' | 'staff' | 'who_came'; who: string | null; account_type: string; reason: string;
  concern_id: string | null; starts_at: string; ends_at: string | null; appeal: string | null;
};

export type PendingVerification = {
  profile_id: string; full_name: string; account_type: string; step: string; submitted_at: string;
  details: Record<string, unknown> | null; files: string[] | null;
};

export type ExpiringCredential = { business_id: string; trading_name: string; kind: string; reference: string; expires_on: string };

export type ReportedReview = {
  review_id: string; job_code: string; author: string | null; subject: string | null; rating: number; body: string | null;
  status: 'visible' | 'hidden'; reports: number; reasons: string[]; moderation_reason: string | null;
};

export type DisputeRow = {
  id: string; job_code: string; opened_by: string | null; reason: string; service_paid_pence: number; kept_pence: number;
  tradesperson_share_pence: number; platform_share_pence: number; refunded_pence: number; created_at: string;
};

export type SearchRow = { kind: 'person' | 'business' | 'job' | 'property'; id: string; title: string; subtitle: string | null };

export type AdminPlan = {
  code: string; name: string; audience: 'landlord' | 'homeowner' | 'agency'; description: string | null; features: string[];
  monthly_pence: number | null; property_max: number | null; extra_property_pence: number | null; manager_limit: number | null;
  commission_bps: number | null; per_property_pence: number | null; min_monthly_pence: number | null; is_active: boolean;
  is_bespoke: boolean; sort_order: number; subscribers: number;
};

export type AdminOffer = {
  id: string; code: string; name: string; plan_code: string; free_months: number; places: number | null; used: number;
  starts_at: string; ends_at: string | null; is_active: boolean;
};

export type Setting = { key: string; int_value: number; description: string; updated_at: string };
export type Discount = { billing_period: 'monthly' | 'three_months' | 'six_months' | 'annual'; months: number; discount_bps: number };
export type ChangeRow = { changed_at: string; changed_by: string; action: string; what: string; item: string | null; fields: string[] };
export type StaffRow = { profile_id: string; full_name: string; email: string; role: Role; added_at: string; removed_at: string | null };
export type AuditRow = { happened_at: string; actor: string; action: string; table_name: string; row_id: string | null; changed: string[] };
export type AccessRow = { happened_at: string; staff: string | null; kind: string; item: string | null; reason: string };
export type PlanOverview = { organisations: number; paying: number; on_offer: number; agencies: number; monthly_revenue_pence: number };

export async function loadDiscounts(): Promise<Discount[]> {
  const { data, error } = await supabase.from('billing_discounts').select('billing_period, months, discount_bps').order('months');
  if (error) throw error;
  return (data ?? []) as Discount[];
}

/** Opens a private file: first records why (the storage rules require it), then makes a 2-minute link. */
export async function openPrivateFile(
  bucket: 'concern-evidence' | 'job-media' | 'verification-evidence', path: string, reason: string, opts: { download?: boolean } = {},
): Promise<void> {
  await rpc('staff_open_document', { p_bucket: bucket, p_path: path, p_reason: reason });
  const name = path.split('/').pop() ?? 'document';
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 120, opts.download ? { download: name } : undefined);
  if (error || !data?.signedUrl) throw error ?? new Error('The file could not be opened.');
  // Opens in a new tab without giving that tab any access back to the dashboard.
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.click();
}

export type DocStep = {
  step: string; status: 'in_review' | 'verified' | 'rejected' | 'expired'; details: Record<string, unknown>; files: string[];
  submitted_at: string; reviewed_at: string | null; review_note: string | null;
};
export type PersonDocuments = {
  id: string; full_name: string; account_type: string; steps: DocStep[];
  business: { id: string; trading_name: string; status: string; companies_house_number: string | null; vat_number: string | null } | null;
  credentials: { kind: string; reference: string; expires_on: string | null; status: string; file: string | null }[];
  team: { profile_id: string; name: string; status: string }[];
  employer: { business_id: string; trading_name: string; owner_profile_id: string } | null;
};
