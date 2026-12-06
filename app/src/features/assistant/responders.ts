/**
 * Chooses which responder the app uses (Part 12e).
 *
 * - "model" (default): real AI answers from the Supabase Edge Function "assistant". The AI key stays
 *   on the server. If the AI isn't set up, is busy, or the person has used today's questions, the
 *   fixed (scripted) answers are used instead, and labelled as such.
 * - "scripted": set EXPO_PUBLIC_ASSISTANT_MODE=scripted in .env.local to never call the AI.
 *
 * The safety rules in engine.ts (emergencies, gas/electrics DIY, "are you a person?") always run
 * before, and check every answer after, whichever responder is used.
 */
import { supabase } from '@/lib/supabase';

import { createAssistant } from './engine';
import { ModelWithFallbackResponder } from './model';
import { ScriptedResponder } from './scripted';

const AI_WAIT_MS = 20_000;

async function askEdgeFunction(body: Record<string, unknown>): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('AI took too long')), AI_WAIT_MS);
  });
  try {
    const { data, error } = await Promise.race([supabase.functions.invoke('assistant', { body }), timeout]);
    if (error) throw error;
    return typeof data?.text === 'string' ? data.text : '';
  } finally {
    clearTimeout(timer);
  }
}

export const assistantMode: 'model' | 'scripted' = process.env.EXPO_PUBLIC_ASSISTANT_MODE === 'scripted' ? 'scripted' : 'model';

export const assistant = createAssistant(
  assistantMode === 'model' ? new ModelWithFallbackResponder(askEdgeFunction) : new ScriptedResponder(),
);
