// =============================================================================
// Beyond DIY - "video-room" Edge Function (Part 8.2: LiveKit)
// Gives the signed-in person a personal, short-lived LiveKit token for a job's call.
//
// Who can join is decided by the DATABASE (public.video_call_access): the
// tradesperson on the job, the person who reported it, and the landlord side.
// The LiveKit API secret lives only in Supabase secrets and never reaches the app.
// Tokens last 2 hours and only allow joining this job's room. Calls aren't recorded.
//
// Secrets needed (Supabase > Edge Functions > Secrets):
//   LIVEKIT_URL         e.g. wss://beyond-diy-abc123.livekit.cloud
//   LIVEKIT_API_KEY     from LiveKit Cloud > Settings > Keys
//   LIVEKIT_API_SECRET  from the same place (shown once)
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const TOKEN_SECONDS = 2 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// LiveKit's open-source meeting page; it joins with our token (no LiveKit account needed by users).
const MEET_PAGE = 'https://meet.livekit.io/custom';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

/** Works with both the older keys (anon / service_role) and the newer publishable / secret keys. */
function key(oldName: string, newName: string): string | undefined {
  const old = Deno.env.get(oldName);
  if (old) return old;
  const json = Deno.env.get(newName);
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json) as Record<string, string>;
    return parsed.default ?? Object.values(parsed)[0];
  } catch {
    return undefined;
  }
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (text: string) => b64url(new TextEncoder().encode(text));

/** The user's id from their (already verified) sign-in token. */
function userIdFrom(authHeader: string): string | null {
  try {
    const payload = authHeader.slice(7).split('.')[1];
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string };
    return typeof json.sub === 'string' && UUID.test(json.sub) ? json.sub : null;
  } catch {
    return null;
  }
}

/** A LiveKit access token (a JWT signed with HMAC-SHA256), built with the Web Crypto API. */
async function liveKitToken(apiKey: string, apiSecret: string, identity: string, name: string, room: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const claims = {
    iss: apiKey,
    sub: identity,
    name,
    nbf: now - 10,
    exp: now + TOKEN_SECONDS,
    video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: false },
  };
  const unsigned = `${b64urlText(JSON.stringify(header))}.${b64urlText(JSON.stringify(claims))}`;
  const cryptoKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(apiSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(unsigned)));
  return `${unsigned}.${b64url(signature)}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });

  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return reply(401, { error: 'Please sign in' });
  const userId = userIdFrom(auth);
  if (!userId) return reply(401, { error: 'Please sign in again' });

  let jobId = '';
  try {
    const body = (await req.json()) as { job_id?: unknown };
    jobId = typeof body.job_id === 'string' ? body.job_id : '';
  } catch {
    // fall through to the check below
  }
  if (!UUID.test(jobId)) return reply(400, { error: 'Invalid job' });

  const url = Deno.env.get('SUPABASE_URL');
  const anon = key('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS');
  const service = key('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');
  const lkUrl = Deno.env.get('LIVEKIT_URL');
  const lkKey = Deno.env.get('LIVEKIT_API_KEY');
  const lkSecret = Deno.env.get('LIVEKIT_API_SECRET');
  if (!url || !anon || !service || !lkUrl || !lkKey || !lkSecret) return reply(500, { error: 'Video calls are not set up yet' });
  if (!lkUrl.startsWith('wss://')) return reply(500, { error: 'Video calls are not set up yet (LIVEKIT_URL must start with wss://)' });

  // 1. Ask the database, AS THIS USER, whether they may join.
  const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const access = await asUser.rpc('video_call_access', { p_job_id: jobId });
  if (access.error) return reply(403, { error: 'You can’t join this call' });
  const row = (access.data as { room_name: string | null; room_expires_at: string | null; display_name: string }[] | null)?.[0];
  if (!row) return reply(403, { error: 'You can’t join this call' });

  // 2. One room per job. Record it (this is also the proof that a call was started).
  const room = `bd-${jobId}`;
  const expiresAt = new Date(Date.now() + TOKEN_SECONDS * 1000);
  if (row.room_name !== room || !row.room_expires_at || new Date(row.room_expires_at).getTime() < Date.now() + 10 * 60 * 1000) {
    const asServer = createClient(url, service, { auth: { persistSession: false } });
    const saved = await asServer.rpc('set_video_room', { p_job_id: jobId, p_room_name: room, p_expires_at: expiresAt.toISOString() });
    if (saved.error) return reply(500, { error: 'Could not start the call. Try again.' });
  }

  // 3. A personal token for this person and this room only.
  const token = await liveKitToken(lkKey, lkSecret, userId, row.display_name, room);
  const meetUrl = `${MEET_PAGE}?liveKitUrl=${encodeURIComponent(lkUrl)}&token=${encodeURIComponent(token)}`;
  return reply(200, { url: meetUrl, server_url: lkUrl, token, room, expires_at: expiresAt.toISOString() });
});
