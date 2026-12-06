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
import { createClient } from 'npm:@supabase/supabase-js@2';

import { buildMessages, cleanHistory, cleanMessage, isRole, tidyAnswer } from './prompt.ts';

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
