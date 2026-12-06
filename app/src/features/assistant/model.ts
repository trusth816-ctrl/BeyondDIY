/**
 * Real AI first, fixed answers if the AI can't answer (Part 12e). No React Native or Supabase
 * imports, so it is tested on its own. The caller passes in how to reach the AI.
 */
import { ScriptedResponder } from './scripted';
import type { AssistantContext, AssistantReply, Responder } from './types';

/** Real AI first; fixed answers if the AI can't answer for any reason. */
export class ModelWithFallbackResponder implements Responder {
  readonly name = 'model' as const;
  constructor(
    private readonly ask: (body: Record<string, unknown>) => Promise<string>,
    private readonly fallback: Responder = new ScriptedResponder(),
  ) {}

  async respond(message: string, ctx: AssistantContext): Promise<AssistantReply> {
    try {
      // Only the question, the account type and recent lines of this chat. No names, emails or addresses.
      const text = await this.ask({ message, role: ctx.role, history: (ctx.history ?? []).slice(-6) });
      if (text.trim()) return { kind: 'answer', responder: 'model', text: text.slice(0, 2000) };
    } catch {
      // fall through to the fixed answers
    }
    return this.fallback.respond(message, ctx);
  }
}
