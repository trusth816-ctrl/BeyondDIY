/**
 * Report a concern, and paused or suspended accounts (Part 12).
 * The database decides who can report a job, when a tradesperson is paused,
 * and what a paused person can't do. These functions only call it.
 */
import type { PickedFile } from '@/features/property/api';
import { readBytes } from '@/lib/read-bytes';
import { supabase } from '@/lib/supabase';

export type ConcernCategory = 'not_on_list' | 'safety' | 'behaviour' | 'fraud' | 'faulty_parts';

export const CATEGORY_LABEL: Record<ConcernCategory, string> = {
  not_on_list: 'Someone not on the list',
  safety: 'Safety',
  behaviour: 'Behaviour',
  fraud: 'Fraud',
  faulty_parts: 'Faulty parts',
};

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' };
const MAX_BYTES = 10 * 1024 * 1024;

/** Uploads one photo into the reporter's own private folder: concern-evidence/{my id}/… */
async function uploadPhoto(myId: string, file: PickedFile): Promise<string> {
  const ext = TYPES[file.mimeType.toLowerCase()];
  if (!ext) throw new Error('Only photos (JPEG, PNG or HEIC) can be added.');
  const bytes = await readBytes(file.uri);
  if (bytes.byteLength > MAX_BYTES) throw new Error('That photo is over 10 MB.');
  const path = `${myId}/concern-${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  const { error } = await supabase.storage.from('concern-evidence').upload(path, bytes, {
    contentType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function submitConcern(input: {
  myId: string;
  category: ConcernCategory;
  jobId: string | null;
  details: string;
  feltUnsafe: boolean;
  photos: PickedFile[];
}): Promise<{ id: string; photosFailed: number }> {
  const paths: string[] = [];
  let failed = 0;
  for (const p of input.photos.slice(0, 6)) {
    try {
      paths.push(await uploadPhoto(input.myId, p));
    } catch {
      failed += 1;
    }
  }
  const { data, error } = await supabase.rpc('submit_concern', {
    p_category: input.category,
    p_job_id: input.jobId,
    p_details: input.details.trim(),
    p_felt_unsafe: input.category === 'safety' && input.feltUnsafe,
    p_files: paths,
  });
  if (error) throw error;
  return { id: data as string, photosFailed: failed };
}

export type ConcernTarget = { jobId: string; jobCode: string; side: 'customer' | 'trade'; title: string; subtitle: string; when: string };

/** The people a report can be about: your recent jobs (last 60 days). */
export async function loadConcernTargets(): Promise<ConcernTarget[]> {
  const { data, error } = await supabase.rpc('my_concern_targets');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    jobId: r.job_id as string,
    jobCode: r.job_code as string,
    side: r.side === 'trade' ? 'trade' : 'customer',
    title: r.title as string,
    subtitle: r.subtitle as string,
    when: r.happened_at as string,
  }));
}

export type MyConcern = {
  id: string;
  category: ConcernCategory;
  status: 'open' | 'investigating' | 'resolved';
  jobCode: string | null;
  createdAt: string;
  paused: boolean;
  about: string | null;
  /** "Who came?" progress: asked, confirmed, not_listed, overdue, or null. */
  whoCame: 'asked' | 'confirmed' | 'not_listed' | 'overdue' | null;
};

export async function loadMyConcerns(): Promise<MyConcern[]> {
  const { data, error } = await supabase.rpc('my_concerns');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    category: r.category as ConcernCategory,
    status: r.status as MyConcern['status'],
    jobCode: (r.job_code as string | null) ?? null,
    createdAt: r.created_at as string,
    paused: Boolean(r.paused),
    about: (r.about as string | null) ?? null,
    whoCame: (r.who_came as MyConcern['whoCame']) ?? null,
  }));
}

export type MyConcernDetail = MyConcern & {
  feltUnsafe: boolean;
  details: string;
  photos: number;
  resolvedAt: string | null;
  stillPaused: boolean;
  whoCameDueAt: string | null;
};

export async function loadMyConcernDetail(id: string): Promise<MyConcernDetail | null> {
  const { data, error } = await supabase.rpc('my_concern_detail', { p_id: id });
  if (error) throw error;
  const r = ((data ?? []) as Record<string, unknown>[])[0];
  if (!r) return null;
  return {
    id: r.id as string,
    category: r.category as ConcernCategory,
    status: r.status as MyConcern['status'],
    jobCode: (r.job_code as string | null) ?? null,
    createdAt: r.created_at as string,
    paused: Boolean(r.paused),
    about: (r.about as string | null) ?? null,
    feltUnsafe: Boolean(r.felt_unsafe),
    details: r.details as string,
    photos: Number(r.photos ?? 0),
    resolvedAt: (r.resolved_at as string | null) ?? null,
    stillPaused: Boolean(r.still_paused),
    whoCame: (r.who_came as MyConcern['whoCame']) ?? null,
    whoCameDueAt: (r.who_came_due_at as string | null) ?? null,
  };
}

export type MySuspension = {
  id: string;
  kind: 'pause' | 'suspension';
  appliesTo: 'account' | 'business';
  message: string;
  endsAt: string | null;
  reviewRequested: boolean;
};

export async function loadMySuspension(): Promise<MySuspension | null> {
  const { data, error } = await supabase.rpc('my_suspension');
  if (error) throw error;
  const r = ((data ?? []) as Record<string, unknown>[])[0];
  if (!r) return null;
  return {
    id: r.suspension_id as string,
    kind: r.kind as MySuspension['kind'],
    appliesTo: r.applies_to as MySuspension['appliesTo'],
    message: r.message as string,
    endsAt: (r.ends_at as string | null) ?? null,
    reviewRequested: Boolean(r.review_requested),
  };
}

export async function requestReview(message: string): Promise<void> {
  const { error } = await supabase.rpc('request_suspension_review', { p_message: message.trim() });
  if (error) throw error;
}

// ---------------------------------------------------------------- "Who came?" (tradespeople)
export type WhoCameRequest = { concernId: string; jobCode: string | null; visitAt: string | null; dueAt: string; overdue: boolean };
export type TeamMember = { id: string; name: string; isMe: boolean };

export async function loadWhoCame(): Promise<{ requests: WhoCameRequest[]; team: TeamMember[] }> {
  const [r, t] = await Promise.all([supabase.rpc('my_who_came_requests'), supabase.rpc('my_verified_team')]);
  if (r.error) throw r.error;
  if (t.error) throw t.error;
  return {
    requests: ((r.data ?? []) as Record<string, unknown>[]).map((x) => ({
      concernId: x.concern_id as string,
      jobCode: (x.job_code as string | null) ?? null,
      visitAt: (x.visit_at as string | null) ?? null,
      dueAt: x.due_at as string,
      overdue: Boolean(x.overdue),
    })),
    team: ((t.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: x.profile_id as string, name: x.name as string, isMe: Boolean(x.is_me) })),
  };
}

/** workerId null = "Someone not on this list". Returns "cleared" or "paused". */
export async function answerWhoCame(concernId: string, workerId: string | null): Promise<'cleared' | 'paused'> {
  const { data, error } = await supabase.rpc('answer_who_came', { p_concern_id: concernId, p_worker_id: workerId });
  if (error) throw error;
  return data as 'cleared' | 'paused';
}
