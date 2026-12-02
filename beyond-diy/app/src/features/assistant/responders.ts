/**
 * Chooses which responder the app uses. Scripted is the default and the only
 * one used in the MVP. To switch to a real AI model later:
 *   1. Deploy a Supabase Edge Function called "assistant" that keeps the model's
 *      key on the server (never in the app). Cost and data protection: confirm.
 *   2. Set EXPO_PUBLIC_ASSISTANT_MODE=model in .env.local.
 * The safety rules in engine.ts still run before and after, whichever is used.
 */
import { supabase } from '@/lib/supabase';

import { createAssistant } from './engine';
import { ScriptedResponder } from './scripted';
import type { AssistantContext, AssistantReply, Responder } from './types';

class EdgeFunctionResponder implements Responder {
  readonly name = 'model' as const;

  async respond(message: string, ctx: AssistantContext): Promise<AssistantReply> {
    // Only the message and role are sent. No names, emails or addresses.
    const { data, error } = await supabase.functions.invoke('assistant', { body: { message, role: ctx.role } });
    if (error) throw error;
    const text = typeof data?.text === 'string' ? data.text.slice(0, 2000) : '';
    if (!text) throw new Error('Empty answer');
    return { kind: 'answer', responder: 'model', text };
  }
}

const mode = process.env.EXPO_PUBLIC_ASSISTANT_MODE === 'model' ? 'model' : 'scripted';

export const assistant = createAssistant(mode === 'model' ? new EdgeFunctionResponder() : new ScriptedResponder());
