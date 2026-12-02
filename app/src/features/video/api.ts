/**
 * Video triage (a call before any quote), the video-fix fee, and asking again
 * after "We couldn't agree". The database decides who may do what.
 */
import { router } from 'expo-router';

import { supabase } from '@/lib/supabase';
import { openExternal } from '@/lib/open-external';

export type TriageOutcome = 'visit_needed' | 'fixed_on_call' | 'not_my_trade' | 'emergency';

/** Turns a failed call to the video-room function into a plain-English reason. */
async function explainVideoError(error: unknown): Promise<string> {
  const e = error as { name?: string; context?: Response };
  if (e.name === 'FunctionsFetchError') return 'No connection to the video service. Check your internet and try again.';
  if (e.name === 'FunctionsRelayError') return 'The video service is busy. Try again in a minute.';
  const res = e.context;
  if (!res || typeof res.status !== 'number') return 'The video call couldn’t start. Try again.';
  let body: { error?: string; msg?: string; message?: string; code?: string } = {};
  try {
    body = (await res.clone().json()) as typeof body;
  } catch {
    // not JSON
  }
  if (body.error) return body.error; // our own message from the function
  if (res.status === 404) return 'Video calls aren’t switched on yet: the “video-room” function isn’t deployed in Supabase (error 404).';
  if (res.status === 401) return 'Supabase didn’t accept your sign-in for video calls (error 401). Sign out and back in; if it keeps happening, the function’s JWT setting needs checking.';
  return `The video call couldn’t start (error ${res.status}${body.msg || body.message ? `: ${body.msg ?? body.message}` : ''}).`;
}

/** Gets this person's private, short-lived call link for a job from our server. */
export async function getVideoCallUrl(jobId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('video-room', { body: { job_id: jobId } });
  if (error) throw new Error(await explainVideoError(error));
  const url = (data as { url?: string } | null)?.url;
  if (!url || !url.startsWith('https://')) throw new Error('The video call couldn’t start. Try again.');
  return url;
}

/** Opens the in-app call screen for a job. */
export function openVideoCall(jobId: string): void {
  router.push({ pathname: '/call/[jobId]', params: { jobId } });
}

/** Fallback: the same call in the phone's browser. */
export async function openVideoCallInBrowser(url: string): Promise<void> {
  await openExternal(url);
}

export async function recordTriage(jobId: string, outcome: TriageOutcome, note: string | null): Promise<void> {
  const { error } = await supabase.rpc('record_triage', { p_job_id: jobId, p_outcome: outcome, p_note: note?.trim() || null });
  if (error) throw error;
}

export async function agreeVideoFix(issueId: string): Promise<void> {
  const { error } = await supabase.rpc('agree_video_fix', { p_issue_id: issueId });
  if (error) throw error;
}

export async function confirmVideoFix(jobId: string, fixed: boolean): Promise<void> {
  const { error } = await supabase.rpc('confirm_video_fix', { p_job_id: jobId, p_fixed: fixed });
  if (error) throw error;
}

/** Creates a new request for the same problem. Returns the new report's id. */
export async function askAgain(issueId: string): Promise<string> {
  const { data, error } = await supabase.rpc('ask_again', { p_issue_id: issueId });
  if (error) throw error;
  return data as string;
}

/** The current video-fix fee in pence (set by Beyond DIY). */
export async function loadVideoFixFee(): Promise<number> {
  const { data } = await supabase.from('app_settings').select('int_value').eq('key', 'video_fix_fee_pence').maybeSingle();
  return (data?.int_value as number | undefined) ?? 2500;
}
