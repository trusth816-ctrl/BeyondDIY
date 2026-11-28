/**
 * Dispatch and jobs. Customers (tenant, landlord side, homeowner) follow who is
 * being asked and who is coming; tradespeople answer offers and update progress.
 * Every call runs as the signed-in person; the database decides what they can see.
 */
import { supabase } from '@/lib/supabase';

import type { CategoryCode } from '../issues/triage';

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

// ---------------------------------------------------------------- Customer side

export type DispatchStatus = {
  jobStatus: string;
  round: number;
  askedName: string | null;
  askedDistanceKm: number | null;
  offerExpiresAt: string | null;
  askedSoFar: number;
  secondsPerOffer: number;
};

export async function loadDispatch(jobId: string): Promise<DispatchStatus | null> {
  const { data, error } = await supabase.rpc('dispatch_status', { p_job_id: jobId });
  if (error) throw error;
  const r = one(
    data as {
      job_status: string;
      dispatch_round: number;
      asked_name: string | null;
      asked_distance_km: number | null;
      offer_expires_at: string | null;
      asked_so_far: number;
      seconds_per_offer: number;
    }[],
  );
  if (!r) return null;
  return {
    jobStatus: r.job_status,
    round: r.dispatch_round,
    askedName: r.asked_name,
    askedDistanceKm: r.asked_distance_km === null ? null : Number(r.asked_distance_km),
    offerExpiresAt: r.offer_expires_at,
    askedSoFar: r.asked_so_far,
    secondsPerOffer: r.seconds_per_offer,
  };
}

/** Moves dispatch on when the countdown ends (expires the offer, asks the next person). */
export async function tickDispatch(jobId: string): Promise<void> {
  const { error } = await supabase.rpc('dispatch_tick', { p_job_id: jobId });
  if (error) throw error;
}

export async function retryDispatch(jobId: string): Promise<void> {
  const { error } = await supabase.rpc('retry_dispatch', { p_job_id: jobId });
  if (error) throw error;
}

export async function setJobCategory(jobId: string, category: CategoryCode): Promise<void> {
  const { error } = await supabase.rpc('set_job_category', { p_job_id: jobId, p_category: category });
  if (error) throw error;
}

export type Tradesperson = {
  name: string;
  business: string;
  etaMinutes: number | null;
  acceptedAt: string | null;
  onWayAt: string | null;
  arrivedAt: string | null;
  rating: number | null;
  reviewCount: number;
  jobsDone: number;
  idChecked: boolean;
  badges: string[];
};

export async function loadTradesperson(jobId: string): Promise<Tradesperson | null> {
  const { data, error } = await supabase.rpc('job_tradesperson', { p_job_id: jobId });
  if (error) throw error;
  const r = one(
    data as {
      attendee_name: string;
      business_name: string;
      eta_minutes: number | null;
      accepted_at: string | null;
      on_way_at: string | null;
      arrived_at: string | null;
      rating: number | null;
      review_count: number;
      jobs_done: number;
      id_checked: boolean;
      badges: string[] | null;
    }[],
  );
  if (!r) return null;
  return {
    name: r.attendee_name,
    business: r.business_name,
    etaMinutes: r.eta_minutes,
    acceptedAt: r.accepted_at,
    onWayAt: r.on_way_at,
    arrivedAt: r.arrived_at,
    rating: r.rating === null ? null : Number(r.rating),
    reviewCount: r.review_count,
    jobsDone: r.jobs_done,
    idChecked: r.id_checked,
    badges: r.badges ?? [],
  };
}

/** Short, plain labels for verified credentials. */
export const BADGE_LABELS: Record<string, string> = {
  gas_safe: 'Gas Safe',
  f_gas: 'F-gas',
  niceic: 'NICEIC',
  napit: 'NAPIT',
  oftec: 'OFTEC',
  watersafe: 'WaterSafe',
  nfrc: 'NFRC',
  public_liability_insurance: 'Insured',
};

// ---------------------------------------------------------------- Tradesperson side

export type MyBusiness = {
  id: string;
  name: string;
  isAvailable: boolean;
  lat: number | null;
  lng: number | null;
  verified: boolean;
};

export async function loadMyBusiness(myId: string): Promise<MyBusiness | null> {
  const { data, error } = await supabase
    .from('trade_businesses')
    .select('id, trading_name, is_available, base_latitude, base_longitude, verification_status')
    .eq('owner_profile_id', myId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id as string,
    name: data.trading_name as string,
    isAvailable: data.is_available as boolean,
    lat: data.base_latitude === null ? null : Number(data.base_latitude),
    lng: data.base_longitude === null ? null : Number(data.base_longitude),
    verified: data.verification_status === 'verified',
  };
}

/**
 * Base areas. We use the middle of an area, never a home address, so a
 * tradesperson's exact location is never stored.
 */
export const BASE_AREAS = [
  { value: 'belfast_central', label: 'Belfast city centre', lat: 54.597, lng: -5.93 },
  { value: 'belfast_north', label: 'North Belfast', lat: 54.63, lng: -5.94 },
  { value: 'belfast_south', label: 'South Belfast', lat: 54.575, lng: -5.94 },
  { value: 'belfast_east', label: 'East Belfast', lat: 54.598, lng: -5.885 },
  { value: 'belfast_west', label: 'West Belfast', lat: 54.59, lng: -5.98 },
  { value: 'lisburn', label: 'Lisburn', lat: 54.516, lng: -6.058 },
  { value: 'newtownabbey', label: 'Newtownabbey', lat: 54.66, lng: -5.91 },
  { value: 'holywood_bangor', label: 'Holywood and Bangor', lat: 54.64, lng: -5.75 },
] as const;
export type BaseArea = (typeof BASE_AREAS)[number]['value'];

/** The listed area closest to the stored base (for showing the current choice). */
export function nearestArea(lat: number | null, lng: number | null): BaseArea | null {
  if (lat === null || lng === null) return null;
  let best: BaseArea | null = null;
  let bestD = Infinity;
  for (const a of BASE_AREAS) {
    const d = (a.lat - lat) ** 2 + (a.lng - lng) ** 2;
    if (d < bestD) {
      bestD = d;
      best = a.value;
    }
  }
  return best;
}

export async function saveAvailability(businessId: string, values: { isAvailable?: boolean; area?: BaseArea }): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (values.isAvailable !== undefined) patch.is_available = values.isAvailable;
  if (values.area) {
    const a = BASE_AREAS.find((x) => x.value === values.area);
    if (a) {
      patch.base_latitude = a.lat;
      patch.base_longitude = a.lng;
    }
  }
  const { error } = await supabase.from('trade_businesses').update(patch).eq('id', businessId);
  if (error) throw error;
}

export async function respondToOffer(offerId: string, accept: boolean, workerId: string | null = null): Promise<void> {
  const { error } = await supabase.rpc('respond_to_offer', { p_offer_id: offerId, p_accept: accept, p_worker_id: workerId });
  if (error) throw error;
}

/** Finds a job I'm on by its code (used straight after accepting an offer). */
export async function findMyJobByCode(code: string): Promise<string | null> {
  const { data, error } = await supabase.from('jobs').select('id').eq('job_code', code).maybeSingle();
  if (error) throw error;
  return (data?.id as string | undefined) ?? null;
}

export type TradeJob = {
  id: string;
  issueId: string;
  code: string;
  requiredTrade: string | null;
  /** Gas, electrical or certificate jobs need the full evidence set. */
  strictEvidence: boolean;
  hasTenant: boolean;
  triageOutcome: string | null;
  videoStarted: boolean;
  videoFixAgreed: boolean;
  videoFixFee: number | null;
  status: string;
  etaMinutes: number | null;
  onWayAt: string | null;
  arrivedAt: string | null;
  description: string;
  category: string;
  isEmergency: boolean;
  emergencyKind: string | null;
  isUrgent: boolean;
  customerFirstName: string | null;
  address: {
    line1: string;
    line2: string | null;
    town: string;
    postcode: string;
    room: string | null;
    accessNotes: string | null;
    bestVisitTimes: string | null;
  } | null;
  addressMessage: string | null;
  photos: { id: string; url: string | null }[];
};

export async function loadTradeJob(id: string): Promise<TradeJob | null> {
  const { data, error } = await supabase
    .from('jobs')
    .select(
      'id, job_code, status, eta_minutes, on_way_at, arrived_at, issue_id, required_trade, triage_outcome, video_room_name, issues(description, is_emergency, emergency_kind, is_urgent, tenancy_id, video_fix_agreed_at, video_fix_fee_pence, issue_categories(label, needs_certificate), issue_photos(id, file_path, created_at))',
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  type Photo = { id: string; file_path: string; created_at: string };
  type Issue = {
    description: string;
    is_emergency: boolean;
    emergency_kind: string | null;
    is_urgent: boolean;
    tenancy_id: string | null;
    video_fix_agreed_at: string | null;
    video_fix_fee_pence: number | null;
    issue_categories: { label: string; needs_certificate: boolean } | { label: string; needs_certificate: boolean }[] | null;
    issue_photos: Photo[] | null;
  };
  const issue = one(data.issues as unknown as Issue | Issue[] | null);
  const photos = (issue?.issue_photos ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));

  const [addr, name, signed] = await Promise.all([
    supabase.rpc('job_address', { p_job_id: id }),
    supabase.rpc('issue_reporter_name', { p_issue_id: data.issue_id as string }),
    photos.length ? supabase.storage.from('job-media').createSignedUrls(photos.map((p) => p.file_path), 300) : Promise.resolve({ data: [], error: null }),
  ]);

  type Addr = {
    address_line1: string;
    address_line2: string | null;
    town: string;
    postcode: string;
    room_name: string | null;
    access_notes: string | null;
    best_visit_times: string | null;
  };
  const a = addr.error ? null : one(addr.data as Addr[]);
  const urls = signed.error || !signed.data ? [] : signed.data.map((s) => s.signedUrl ?? null);

  const requiredTrade = (data.required_trade as string | null) ?? null;
  return {
    id: data.id as string,
    issueId: data.issue_id as string,
    code: data.job_code as string,
    requiredTrade,
    strictEvidence: !!one(issue?.issue_categories)?.needs_certificate || requiredTrade === 'gas' || requiredTrade === 'electrical',
    hasTenant: !!issue?.tenancy_id,
    triageOutcome: (data.triage_outcome as string | null) ?? null,
    videoStarted: !!data.video_room_name,
    videoFixAgreed: !!issue?.video_fix_agreed_at,
    videoFixFee: issue?.video_fix_fee_pence ?? null,
    status: data.status as string,
    etaMinutes: data.eta_minutes as number | null,
    onWayAt: data.on_way_at as string | null,
    arrivedAt: data.arrived_at as string | null,
    description: issue?.description ?? '',
    category: one(issue?.issue_categories)?.label ?? 'Job',
    isEmergency: issue?.is_emergency ?? false,
    emergencyKind: issue?.emergency_kind ?? null,
    isUrgent: issue?.is_urgent ?? false,
    customerFirstName: typeof name.data === 'string' ? name.data.split(' ')[0] : null,
    address: a
      ? {
          line1: a.address_line1,
          line2: a.address_line2,
          town: a.town,
          postcode: a.postcode,
          room: a.room_name,
          accessNotes: a.access_notes,
          bestVisitTimes: a.best_visit_times,
        }
      : null,
    addressMessage: addr.error ? 'This job is finished, so the address is no longer shown.' : null,
    photos: photos.map((p, i) => ({ id: p.id, url: urls[i] ?? null })),
  };
}

export async function updateProgress(jobId: string, step: 'on_way' | 'arrived', etaMinutes?: number): Promise<void> {
  const { error } = await supabase.rpc('update_job_progress', {
    p_job_id: jobId,
    p_step: step,
    p_eta_minutes: etaMinutes ?? null,
  });
  if (error) throw error;
}
