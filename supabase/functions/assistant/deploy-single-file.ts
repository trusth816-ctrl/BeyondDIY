// =============================================================================
// GENERATED FILE: paste THIS file into the Supabase dashboard (Edge Functions > assistant).
// It is index.ts and prompt.ts joined together, so you only paste one file.
// Don't edit it by hand: change index.ts / prompt.ts and regenerate.
// =============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

// =============================================================================
// Beyond DIY - help assistant: the instructions given to the AI, and input/output cleaning.
// Plain TypeScript with no Deno or Node APIs, so it is tested with the app's test runner.
// The app's own safety rules (emergencies, gas/electrics DIY, "are you a person?") run
// BEFORE anything reaches here and check every answer AFTER, whatever the AI says.
// =============================================================================

export const ROLES = ['owner', 'manager', 'tenant', 'homeowner', 'tradesperson', 'worker', 'team_member', 'admin'] as const;
export type Role = (typeof ROLES)[number];
export type Turn = { role: 'user' | 'assistant'; text: string };

export const MAX_MESSAGE = 1000;
const MAX_TURNS = 6;
const MAX_TURN_CHARS = 600;
export const MAX_ANSWER_CHARS = 1200;

const ROLE_GUIDE: Record<Role, string> = {
  owner:
    'The person is a LANDLORD. They add properties, invite tenants with an 8-character code (works once, 7 days), approve or decline tenant reports under Issues, approve every price (service fee before the visit; parts after inspection), and pay by "Accept and pay". They can invite managers and choose a plan under Plan.',
  manager:
    'The person is a property MANAGER or letting agent working for landlords. They see the properties landlords share with them, handle reports and approvals the landlord allows, and can be on a paid Agency plan.',
  homeowner: 'The person is a HOMEOWNER. They report problems for their own home, approve prices and pay through the app.',
  team_member: 'The person is a TEAM MEMBER helping a landlord. They do what the landlord has allowed.',
  tenant:
    'The person is a TENANT. They tap Report on the bottom bar, choose the problem type, describe it and add a photo. The landlord approves the visit (not needed in an emergency). Tenants never pay through the app. Before a visit they see the tradesperson\'s name, photo and job code. If anyone else turns up they must not let them in and should use Report a concern (shield icon at the top).',
  tradesperson:
    'The person is a TRADESPERSON (business owner). New job requests appear under Jobs for 15 seconds when they are the closest available verified tradesperson. They send a service-fee quote after accepting, then an itemised parts quote after inspecting. They receive their full price; Beyond DIY\'s commission is added on top for the customer. They get verified under Verify (ID and selfie, right to work, insurance, basic AccessNI check, trade registrations). Payouts are under Payouts. If asked "Who came?" about a job, they answer from their verified team list within the time shown.',
  worker:
    'The person is a WORKER employed by a tradesperson\'s business. They see jobs their employer assigns. They are verified separately (ID, right to work, basic AccessNI, Gas Safe if they do gas work).',
  admin: 'The person is Beyond DIY STAFF. Staff work is done in the separate staff dashboard on a computer, not in this app.',
};

/** The instructions sent with every question. Kept short to stay inside the free plan's limits. */
export function systemPrompt(role: Role): string {
  return [
    'You are the Beyond DIY help assistant, an AI. Beyond DIY is a new app in Northern Ireland connecting landlords, homeowners, tenants and letting agents with verified local tradespeople for repairs and safety checks.',
    ROLE_GUIDE[role],
    'How it works: a problem is reported; the landlord approves; the closest available verified tradesperson is alerted (15 seconds each, nearest first); there is a video call to look at the problem; prices are approved before work; payment is held by the payment provider (not Beyond DIY) and released when the job is closed with photos and documents. Disputes before work starts: 35% of the service fee is kept and the rest refunded; later problems are reviewed by the team. Plans: free Starter for 1 to 2 properties; paid plans by number of properties, with discounts for paying 3, 6 or 12 months ahead; managers invited by a landlord are free; a paid Agency plan for letting agents. Exact prices are on the Plan screen, so never quote a plan price.',
    'Northern Ireland basics (general information only, not legal advice): landlords must have interlinked smoke and heat alarms and a carbon monoxide alarm; gas appliances need a yearly check by a Gas Safe engineer; electrical installations in private lets need an inspection (EICR) at least every 5 years; landlord registration lasts 3 years; HMO licences come from the NI HMO Unit. Emergency numbers: 999; NI Gas Emergency 0800 002 001; NIE Networks (power) 03457 643 643; NI Water 03457 440 088.',
    'Rules: Reply in British English, plain text, no markdown, headings or tables. Keep it under 120 words; use short lines starting with "• " only for steps. Be warm and practical. Never give instructions for gas, boiler, flue or mains electrical work: say a verified tradesperson must do it and suggest Report a problem. Simple safe checks are fine (is the heating on, is a radiator valve open, is the trip switch up). If something sounds dangerous, tell them to call 999 or the right emergency line. Never say you are a person. Do not invent app features, prices, timings or policies: if you are not sure, say so and suggest contacting the Beyond DIY team. Do not ask for personal details such as addresses, phone numbers or share codes. For legal or tax questions give general information and suggest a solicitor or the council. Only help with home repairs, safety, tenancies and using Beyond DIY; politely decline anything else.',
  ].join('\n\n');
}

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}

/** Removes control characters and trims. */
function clean(text: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

/** Keeps only the last few valid turns, each shortened, so a long chat can't blow the limits. */
export function cleanHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  const turns: Turn[] = [];
  for (const t of raw.slice(-MAX_TURNS)) {
    if (!t || typeof t !== 'object') continue;
    const { role, text } = t as { role?: unknown; text?: unknown };
    if ((role === 'user' || role === 'assistant') && typeof text === 'string' && text.trim()) {
      turns.push({ role, text: clean(text, MAX_TURN_CHARS) });
    }
  }
  return turns;
}

export function cleanMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const m = clean(raw, MAX_MESSAGE);
  return m.length ? m : null;
}

/** The messages sent to the AI (OpenAI-compatible chat format). */
export function buildMessages(role: Role, history: Turn[], message: string) {
  return [
    { role: 'system' as const, content: systemPrompt(role) },
    ...history.map((t) => ({ role: t.role, content: t.text })),
    { role: 'user' as const, content: message },
  ];
}

/** Turns the AI's answer into plain text for the chat bubble (no markdown), at a safe length. */
export function tidyAnswer(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let t = raw.replace(/\r/g, '');
  t = t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
  t = t.replace(/^#{1,6}\s*/gm, '');
  t = t.replace(/^\s*[-*]\s+/gm, '• ');
  t = t.replace(/^\s*\|.*\|\s*$/gm, '').replace(/\n{3,}/g, '\n\n');
  t = t.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)');
  t = t.trim();
  if (t.length > MAX_ANSWER_CHARS) {
    const cut = t.slice(0, MAX_ANSWER_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('\n'));
    t = (end > 400 ? cut.slice(0, end + 1) : cut).trim() + ' …';
  }
  return t;
}

// =============================================================================
// Beyond DIY - "assistant" Edge Function (Part 12e): real AI answers for the help chat.
//
// - Signed-in people only. A daily limit per person is checked in the database
//   (public.assistant_take_quota, setting "assistant_daily_limit").
// - Sends only the question, the person's account type and the last few chat lines.
//   Never names, emails or addresses from the database.
// - The AI key lives only in Supabase secrets. The app never sees it.
// - Any problem (no key, limit reached, AI busy or down) returns an error, and the app
//   answers with its fixed answers instead. Emergency rules always run in the app first.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   AI_API_KEY           required: the key from console.groq.com (or another OpenAI-compatible provider)
//   AI_BASE_URL          optional, default https://api.groq.com/openai/v1
//   AI_MODEL             optional, default openai/gpt-oss-120b
//   AI_FALLBACK_MODEL    optional, default openai/gpt-oss-20b (used when the first is busy)
// =============================================================================

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const TIMEOUT_MS = 15_000;

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

/** Works with both the older anon key and the newer publishable keys. */
function publishableKey(): string | undefined {
  const old = Deno.env.get('SUPABASE_ANON_KEY');
  if (old) return old;
  const json = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json) as Record<string, string>;
    return parsed.default ?? Object.values(parsed)[0];
  } catch {
    return undefined;
  }
}

type AiResult = { ok: true; text: string; model: string } | { ok: false; status: number };

async function askModel(baseUrl: string, apiKey: string, model: string, messages: ReturnType<typeof buildMessages>): Promise<AiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const body: Record<string, unknown> = { model, messages, temperature: 0.3, max_tokens: 700 };
    // Reasoning models (gpt-oss) think less, so answers come back quickly and cheaply.
    if (model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const text = tidyAnswer(data.choices?.[0]?.message?.content);
    return text ? { ok: true, text, model } : { ok: false, status: 502 };
  } catch {
    return { ok: false, status: 504 };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });

  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return reply(401, { error: 'Please sign in' });

  let body: { message?: unknown; role?: unknown; history?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return reply(400, { error: 'Bad request' });
  }
  const message = cleanMessage(body.message);
  if (!message) return reply(400, { error: 'Type a question' });
  if (!isRole(body.role)) return reply(400, { error: 'Bad request' });
  const history = cleanHistory(body.history);

  const url = Deno.env.get('SUPABASE_URL');
  const anon = publishableKey();
  const apiKey = Deno.env.get('AI_API_KEY');
  if (!url || !anon || !apiKey) return reply(503, { error: 'not_configured' });

  // As THIS person: proves they're signed in and counts today's questions.
  const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const quota = await asUser.rpc('assistant_take_quota');
  if (quota.error) return reply(401, { error: 'Please sign in again' });
  if (quota.data !== true) return reply(429, { error: 'daily_limit' });

  const baseUrl = Deno.env.get('AI_BASE_URL') || 'https://api.groq.com/openai/v1';
  const models = [Deno.env.get('AI_MODEL') || 'openai/gpt-oss-120b', Deno.env.get('AI_FALLBACK_MODEL') || 'openai/gpt-oss-20b'];
  const messages = buildMessages(body.role, history, message);

  for (const model of [...new Set(models)]) {
    const r = await askModel(baseUrl, apiKey, model, messages);
    if (r.ok) return reply(200, { text: r.text, model: r.model });
    // A bad key or bad request won't get better with another model.
    if (r.status === 401 || r.status === 403 || r.status === 400) return reply(503, { error: 'ai_unavailable' });
  }
  return reply(503, { error: 'ai_busy' });
});
