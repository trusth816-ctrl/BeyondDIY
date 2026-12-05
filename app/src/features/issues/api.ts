/**
 * Reports ("issues") and their photos. Everything runs as the signed-in person:
 * the database decides who can report, see, approve, decline or cancel.
 */

import type { PickedFile } from '@/features/property/api';
import { supabase } from '@/lib/supabase';

import type { CategoryCode } from './triage';
import { readBytes } from '@/lib/read-bytes';

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

// ---------------------------------------------------------------- Where the problem is

export type ReportPlace = {
  propertyId: string;
  label: string;
  rooms: { id: string; name: string }[];
  /** Tenants who rent a room report against that room. */
  fixedRoomId: string | null;
};

/** Properties the signed-in landlord, manager, team member or homeowner can report at. */
export async function loadManagedPlaces(): Promise<ReportPlace[]> {
  const { data, error } = await supabase
    .from('properties')
    .select('id, nickname, address_line1, letting_mode, rooms(id, name)')
    .order('address_line1');
  if (error) throw error;
  return (data ?? []).map((p) => ({
    propertyId: p.id as string,
    label: (p.nickname as string | null) ?? (p.address_line1 as string),
    rooms: ((p.rooms as { id: string; name: string }[] | null) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
    fixedRoomId: null,
  }));
}

// ---------------------------------------------------------------- Reporting

export type ReportResult = {
  issueId: string;
  jobId: string | null;
  status: 'awaiting_approval' | 'approved';
  isEmergency: boolean;
  emergencyKind: string | null;
};

export async function submitReport(input: {
  propertyId: string;
  roomId: string | null;
  category: CategoryCode;
  description: string;
  flaggedEmergency: boolean;
}): Promise<ReportResult> {
  const { data, error } = await supabase.rpc('report_issue', {
    p_property_id: input.propertyId,
    p_room_id: input.roomId,
    p_category: input.category,
    p_description: input.description.trim(),
    p_app_flagged_emergency: input.flaggedEmergency,
  });
  if (error) throw error;
  const row = one(data as { issue_id: string; job_id: string | null; status: ReportResult['status']; is_emergency: boolean; emergency_kind: string | null }[]);
  if (!row) throw new Error('The report was not saved. Please try again.');
  return { issueId: row.issue_id, jobId: row.job_id, status: row.status, isEmergency: row.is_emergency, emergencyKind: row.emergency_kind };
}

const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' };
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** Uploads one photo into the report's own private folder: job-media/{issue_id}/photo-….jpg */
export async function uploadIssuePhoto(issueId: string, file: PickedFile): Promise<void> {
  const ext = PHOTO_TYPES[file.mimeType.toLowerCase()];
  if (!ext) throw new Error('Only photos (JPEG, PNG or HEIC) can be added.');
  if (file.size && file.size > MAX_PHOTO_BYTES) throw new Error('That photo is over 10 MB.');
  const bytes = await readBytes(file.uri);
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new Error('That photo is over 10 MB.');
  const path = `${issueId}/photo-${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  const contentType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  const up = await supabase.storage.from('job-media').upload(path, bytes, { contentType, upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from('issue_photos').insert({ issue_id: issueId, file_path: path });
  if (error) throw error;
}

/** Uploads several photos; returns how many failed (the report is already saved). */
export async function uploadIssuePhotos(issueId: string, files: PickedFile[]): Promise<number> {
  let failed = 0;
  for (const f of files) {
    try {
      await uploadIssuePhoto(issueId, f);
    } catch {
      failed += 1;
    }
  }
  return failed;
}

// ---------------------------------------------------------------- One report

export type IssueStatus = 'awaiting_approval' | 'approved' | 'declined' | 'cancelled';

export type IssueDetail = {
  id: string;
  description: string;
  status: IssueStatus;
  categoryCode: CategoryCode;
  categoryLabel: string;
  isEmergency: boolean;
  emergencyKind: string | null;
  isUrgent: boolean;
  createdAt: string;
  declineReason: string | null;
  reportedByMe: boolean;
  reporterName: string | null;
  address: string | null;
  roomName: string | null;
  job: { id: string; code: string; status: string; triageOutcome: string | null; safetyFlag: boolean } | null;
  followUpOf: string | null;
  followUpId: string | null;
  videoFixAgreed: boolean;
  videoFixFee: number | null;
  photos: { id: string; url: string | null }[];
};

export async function loadIssueDetail(id: string, myId: string | undefined): Promise<IssueDetail | null> {
  const { data, error } = await supabase
    .from('issues')
    .select(
      'id, description, status, category_code, is_emergency, emergency_kind, is_urgent, created_at, decline_reason, reported_by, room_id, follow_up_of, video_fix_agreed_at, video_fix_fee_pence, issue_categories(label), properties(address_line1, town), jobs(id, job_code, status, triage_outcome, safety_flag_concern_id), issue_photos(id, file_path, created_at)',
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  type Photo = { id: string; file_path: string; created_at: string };
  const photos = ((data.issue_photos as Photo[] | null) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
  let urls: (string | null)[] = photos.map(() => null);
  if (photos.length > 0) {
    // Short-lived links (5 minutes) so photos can't be shared around.
    const signed = await supabase.storage.from('job-media').createSignedUrls(photos.map((p) => p.file_path), 300);
    if (!signed.error && signed.data) urls = signed.data.map((s) => s.signedUrl ?? null);
  }

  const [nameRes, roomRes, followRes] = await Promise.all([
    supabase.rpc('issue_reporter_name', { p_issue_id: id }),
    data.room_id ? supabase.from('rooms').select('name').eq('id', data.room_id as string).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('issues').select('id').eq('follow_up_of', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);

  const cat = one(data.issue_categories as { label: string } | { label: string }[] | null);
  const prop = one(data.properties as { address_line1: string; town: string } | { address_line1: string; town: string }[] | null);
  type JobRow = { id: string; job_code: string; status: string; triage_outcome: string | null; safety_flag_concern_id: string | null };
  const job = one(data.jobs as JobRow | JobRow[] | null);
  return {
    id: data.id as string,
    description: data.description as string,
    status: data.status as IssueStatus,
    categoryCode: data.category_code as CategoryCode,
    categoryLabel: cat?.label ?? 'Other',
    isEmergency: data.is_emergency as boolean,
    emergencyKind: data.emergency_kind as string | null,
    isUrgent: data.is_urgent as boolean,
    createdAt: data.created_at as string,
    declineReason: data.decline_reason as string | null,
    reportedByMe: !!myId && data.reported_by === myId,
    reporterName: typeof nameRes.data === 'string' ? nameRes.data : null,
    address: prop ? [prop.address_line1, prop.town].filter(Boolean).join(', ') : null,
    roomName: (roomRes.data as { name: string } | null)?.name ?? null,
    job: job ? { id: job.id, code: job.job_code, status: job.status, triageOutcome: job.triage_outcome, safetyFlag: !!job.safety_flag_concern_id } : null,
    followUpOf: (data.follow_up_of as string | null) ?? null,
    followUpId: (followRes.data as { id: string } | null)?.id ?? null,
    videoFixAgreed: !!data.video_fix_agreed_at,
    videoFixFee: (data.video_fix_fee_pence as number | null) ?? null,
    photos: photos.map((p, i) => ({ id: p.id, url: urls[i] ?? null })),
  };
}

export async function decideIssue(id: string, approve: boolean, category: CategoryCode | null, reason: string | null): Promise<void> {
  const { error } = await supabase.rpc('decide_issue', {
    p_issue_id: id,
    p_approve: approve,
    p_category: category,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function cancelIssue(id: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_issue', { p_issue_id: id });
  if (error) throw error;
}

/** "Today, 14:02" or "12 Nov, 09:15". */
export function whenText(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}
