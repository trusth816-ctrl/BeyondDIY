/**
 * Job evidence (before/after photos, part photos with batch numbers, supplier
 * invoice, certificate), closing the job, reviews and repair history.
 * The database enforces every rule; the app shows the same checklist.
 */
import { File } from 'expo-file-system';

import type { PickedFile } from '@/features/property/api';
import { supabase } from '@/lib/supabase';

export type EvidenceKind = 'before_photo' | 'after_photo' | 'part_photo' | 'supplier_invoice' | 'certificate' | 'other';

export const EVIDENCE_LABELS: Record<EvidenceKind, string> = {
  before_photo: 'Before photo',
  after_photo: 'After photo',
  part_photo: 'Part photo with batch number',
  supplier_invoice: 'Supplier invoice',
  certificate: 'Certificate',
  other: 'Other',
};

export type Evidence = { id: string; kind: EvidenceKind; batchNumber: string | null; createdAt: string; url: string | null; isPdf: boolean };

export async function loadEvidence(jobId: string): Promise<Evidence[]> {
  const { data, error } = await supabase
    .from('job_evidence')
    .select('id, kind, file_path, batch_number, created_at')
    .eq('job_id', jobId)
    .order('created_at');
  if (error) throw error;
  const rows = data ?? [];
  let urls: (string | null)[] = rows.map(() => null);
  if (rows.length) {
    const signed = await supabase.storage.from('job-media').createSignedUrls(rows.map((r) => r.file_path as string), 300);
    if (!signed.error && signed.data) urls = signed.data.map((s) => s.signedUrl ?? null);
  }
  return rows.map((r, i) => ({
    id: r.id as string,
    kind: r.kind as EvidenceKind,
    batchNumber: r.batch_number as string | null,
    createdAt: r.created_at as string,
    url: urls[i] ?? null,
    isPdf: (r.file_path as string).endsWith('.pdf'),
  }));
}

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'application/pdf': 'pdf' };
const MAX_BYTES = 10 * 1024 * 1024;

/** Uploads into job-media/{issue_id}/evidence/ and records it against the job. */
export async function uploadEvidence(issueId: string, jobId: string, kind: EvidenceKind, file: PickedFile, batchNumber: string | null): Promise<void> {
  const ext = TYPES[file.mimeType.toLowerCase()];
  if (!ext) throw new Error('Only photos (JPEG, PNG, HEIC) and PDFs can be added.');
  if (file.size && file.size > MAX_BYTES) throw new Error('That file is over 10 MB.');
  const bytes = await new File(file.uri).arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new Error('That file is over 10 MB.');
  const path = `${issueId}/evidence/${kind.replace('_', '-')}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  const contentType = ext === 'pdf' ? 'application/pdf' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  const up = await supabase.storage.from('job-media').upload(path, bytes, { contentType, upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from('job_evidence').insert({ job_id: jobId, kind, file_path: path, batch_number: batchNumber?.trim() || null });
  if (error) throw error;
}

export async function closeJob(jobId: string, gasSafeId: string | null): Promise<void> {
  const { error } = await supabase.rpc('complete_job', { p_job_id: jobId, p_gas_safe_id_number: gasSafeId?.trim() || null });
  if (error) throw error;
}

/** Same rules as public.complete_job. */
export function evidenceChecklist(evidence: Evidence[], strict: boolean): { kind: EvidenceKind; label: string; done: boolean }[] {
  const has = (k: EvidenceKind) => evidence.some((e) => e.kind === k && (k !== 'part_photo' || !!e.batchNumber));
  const needed: EvidenceKind[] = strict ? ['before_photo', 'after_photo', 'part_photo', 'supplier_invoice', 'certificate'] : ['before_photo', 'after_photo'];
  return needed.map((k) => ({ kind: k, label: EVIDENCE_LABELS[k], done: has(k) }));
}

export const GAS_SAFE_ID = /^[0-9]{6,7}$/;

// ---------------------------------------------------------------- Reviews

export type ReviewSubject = 'tradesperson' | 'landlord' | 'tenant';

export async function myReviewsForJob(jobId: string, myId: string): Promise<{ subject: ReviewSubject; rating: number }[]> {
  const { data, error } = await supabase.from('reviews').select('subject_kind, rating').eq('job_id', jobId).eq('author_id', myId);
  if (error) throw error;
  return (data ?? []).map((r) => ({ subject: r.subject_kind as ReviewSubject, rating: r.rating as number }));
}

export async function leaveReview(jobId: string, subject: ReviewSubject, rating: number, body: string): Promise<void> {
  const { error } = await supabase.rpc('leave_review', { p_job_id: jobId, p_subject: subject, p_rating: rating, p_body: body.trim() || null });
  if (error) throw error;
}

export type ReviewRow = { id: string; rating: number; body: string | null; createdAt: string; author: string; reply: string | null };

export async function loadTradespersonReviews(jobId: string): Promise<ReviewRow[]> {
  const { data, error } = await supabase.rpc('tradesperson_reviews', { p_job_id: jobId });
  if (error) throw error;
  return ((data ?? []) as { id: string; rating: number; body: string | null; created_at: string; author_label: string; reply_body: string | null }[]).map((r) => ({
    id: r.id,
    rating: r.rating,
    body: r.body,
    createdAt: r.created_at,
    author: r.author_label,
    reply: r.reply_body,
  }));
}

export type MyReviewRow = ReviewRow & { subject: ReviewSubject; status: 'visible' | 'hidden'; moderationReason: string | null; jobCode: string };

export async function loadMyReviews(): Promise<MyReviewRow[]> {
  const { data, error } = await supabase.rpc('my_reviews');
  if (error) throw error;
  return (
    (data ?? []) as {
      id: string;
      subject_kind: ReviewSubject;
      rating: number;
      body: string | null;
      status: 'visible' | 'hidden';
      moderation_reason: string | null;
      created_at: string;
      author_label: string;
      reply_body: string | null;
      job_code: string;
    }[]
  ).map((r) => ({
    id: r.id,
    subject: r.subject_kind,
    rating: r.rating,
    body: r.body,
    status: r.status,
    moderationReason: r.moderation_reason,
    createdAt: r.created_at,
    author: r.author_label,
    reply: r.reply_body,
    jobCode: r.job_code,
  }));
}

export async function replyToReview(reviewId: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('reply_to_review', { p_review_id: reviewId, p_body: body.trim() });
  if (error) throw error;
}

export async function reportReview(reviewId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('report_review', { p_review_id: reviewId, p_reason: reason.trim() });
  if (error) throw error;
}

// ---------------------------------------------------------------- Repair history

export type HistoryRow = {
  issueId: string;
  jobCode: string;
  category: string;
  closedAt: string | null;
  business: string | null;
  evidenceCount: number;
  hasCertificate: boolean;
  paidPence: number | null;
  settled: boolean;
};

export async function loadPropertyHistory(propertyId: string): Promise<HistoryRow[]> {
  const { data, error } = await supabase.rpc('property_history', { p_property_id: propertyId });
  if (error) throw error;
  return (
    (data ?? []) as {
      issue_id: string;
      job_code: string;
      category: string;
      closed_at: string | null;
      business_name: string | null;
      evidence_count: number;
      has_certificate: boolean;
      paid_pence: number | null;
      status: string;
    }[]
  ).map((r) => ({
    issueId: r.issue_id,
    jobCode: r.job_code,
    category: r.category,
    closedAt: r.closed_at,
    business: r.business_name,
    evidenceCount: r.evidence_count,
    hasCertificate: r.has_certificate,
    paidPence: r.paid_pence,
    settled: r.status === 'settled_by_dispute_rule',
  }));
}
