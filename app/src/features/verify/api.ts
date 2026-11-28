/**
 * Verification steps and workers. People upload their OWN documents to the
 * private "verification-evidence" bucket ({profile_id}/...). Every field is
 * checked again by the database, and only Beyond DIY can mark a step verified.
 */
import { File } from 'expo-file-system';

import type { PickedFile } from '@/features/property/api';
import { supabase } from '@/lib/supabase';

export type StepKey = 'id_selfie' | 'right_to_work' | 'insurance' | 'trade_registration' | 'criminal_record' | 'reference' | 'business' | 'agreement';
export type StepStatus = 'in_review' | 'verified' | 'rejected' | 'expired' | null;

export const STEP_INFO: Record<StepKey, { title: string; subtitle: string }> = {
  id_selfie: { title: 'ID and selfie', subtitle: 'Prove who you are' },
  right_to_work: { title: 'Right to work', subtitle: 'Checked with the Home Office' },
  insurance: { title: 'Insurance', subtitle: 'Public liability cover' },
  trade_registration: { title: 'Trade registration', subtitle: 'Gas Safe, NICEIC, NAPIT, OFTEC or F-gas' },
  criminal_record: { title: 'Criminal record check', subtitle: 'AccessNI basic check' },
  reference: { title: 'Reference', subtitle: 'Optional: a recent client or employer' },
  business: { title: 'Business and payouts', subtitle: 'How you trade and get paid' },
  agreement: { title: 'Platform agreement', subtitle: 'The rules for every job' },
};

export type StepRow = { step: StepKey; required: boolean; status: StepStatus; reviewNote: string | null; submittedAt: string | null };
export type MyVerification = { steps: StepRow[]; accountStatus: string | null };

export async function loadMyVerification(): Promise<MyVerification> {
  const { data, error } = await supabase.rpc('my_verification');
  if (error) throw error;
  const rows = (data ?? []) as { step: StepKey; required: boolean; status: StepStatus; review_note: string | null; submitted_at: string | null; account_status: string | null }[];
  return {
    steps: rows.map((r) => ({ step: r.step, required: r.required, status: r.status, reviewNote: r.review_note, submittedAt: r.submitted_at })),
    accountStatus: rows[0]?.account_status ?? null,
  };
}

/** My own saved details for a step (to fill the form in again). */
export async function loadMyStep(step: StepKey): Promise<{ status: StepStatus; details: Record<string, unknown>; reviewNote: string | null } | null> {
  const { data, error } = await supabase.from('verification_steps').select('status, details, review_note').eq('step', step).maybeSingle();
  if (error) throw error;
  return data ? { status: data.status as StepStatus, details: (data.details ?? {}) as Record<string, unknown>, reviewNote: data.review_note as string | null } : null;
}

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'application/pdf': 'pdf' };
const MAX_BYTES = 10 * 1024 * 1024;

/** Uploads into verification-evidence/{my id}/{label}-….ext and returns the path. */
export async function uploadVerificationFile(myId: string, label: string, file: PickedFile): Promise<string> {
  const ext = TYPES[file.mimeType.toLowerCase()];
  if (!ext) throw new Error('Only photos (JPEG, PNG, HEIC) and PDFs can be added.');
  if (file.size && file.size > MAX_BYTES) throw new Error('That file is over 10 MB.');
  const bytes = await new File(file.uri).arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new Error('That file is over 10 MB.');
  const safe = label.replace(/[^a-z0-9_-]/gi, '').slice(0, 30) || 'file';
  const path = `${myId}/${safe}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  const contentType = ext === 'pdf' ? 'application/pdf' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  const { error } = await supabase.storage.from('verification-evidence').upload(path, bytes, { contentType, upsert: false });
  if (error) throw error;
  return path;
}

export async function submitStep(step: StepKey, details: Record<string, unknown>, files: string[] = []): Promise<void> {
  const { error } = await supabase.rpc('submit_verification_step', { p_step: step, p_details: details, p_files: files });
  if (error) throw error;
}

export async function loadTrades(): Promise<{ code: string; label: string }[]> {
  const { data, error } = await supabase.from('trades').select('code, label').order('label');
  if (error) throw error;
  return (data ?? []) as { code: string; label: string }[];
}

// ---------------------------------------------------------------- Workers

export type WorkerRole = 'employee' | 'apprentice' | 'extra_help';
export const ROLE_LABELS: Record<WorkerRole, string> = { employee: 'Employee', apprentice: 'Apprentice', extra_help: 'Extra help' };

export type TeamMember = {
  linkId: string;
  profileId: string | null;
  name: string;
  email: string;
  role: WorkerRole | null;
  doesGas: boolean;
  status: 'invited' | 'active';
  verified: boolean;
  gasOk: boolean;
  stepsDone: number;
  stepsRequired: number;
};

export async function loadMyTeam(): Promise<TeamMember[]> {
  const { data, error } = await supabase.rpc('my_team');
  if (error) throw error;
  return (
    (data ?? []) as {
      link_id: string;
      worker_profile_id: string | null;
      name: string;
      email: string;
      worker_role: WorkerRole | null;
      does_gas: boolean;
      link_status: 'invited' | 'active';
      verified: boolean;
      gas_ok: boolean;
      steps_done: number;
      steps_required: number;
    }[]
  ).map((r) => ({
    linkId: r.link_id,
    profileId: r.worker_profile_id,
    name: r.name,
    email: r.email,
    role: r.worker_role,
    doesGas: r.does_gas,
    status: r.link_status,
    verified: r.verified,
    gasOk: r.gas_ok,
    stepsDone: r.steps_done,
    stepsRequired: r.steps_required,
  }));
}

export async function inviteWorker(email: string, name: string, role: WorkerRole, doesGas: boolean): Promise<void> {
  const { error } = await supabase.rpc('invite_worker_details', { p_email: email.trim(), p_name: name.trim(), p_role: role, p_does_gas: doesGas });
  if (error) throw error;
}

export async function endWorker(linkId: string): Promise<void> {
  const { error } = await supabase.rpc('end_worker_link', { p_link_id: linkId });
  if (error) throw error;
}
