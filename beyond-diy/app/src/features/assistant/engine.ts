/**
 * The assistant pipeline. Order matters and must not change:
 *   1. Emergency rules  -> fixed emergency reply (no responder is asked)
 *   2. Gas / mains electrics DIY -> fixed refusal
 *   3. Safety, harassment, fraud worries -> Report a concern
 *   4. "Are you a person?" -> always "No, automated assistant"
 *   5. The responder (scripted now, a real model later)
 *   6. Its answer is checked; anything that breaks the rules is replaced
 */
import {
  answerBreaksRules,
  asksIfHuman,
  concernReply,
  detectEmergency,
  diyRefusal,
  emergencyReply,
  isConcern,
  isGasOrElectricsDiy,
  MAX_MESSAGE_LENGTH,
  notAPersonReply,
} from './safety';
import type { AssistantContext, AssistantReply, Responder } from './types';

export function createAssistant(responder: Responder) {
  return {
    responderName: responder.name,
    async ask(raw: string, ctx: AssistantContext): Promise<AssistantReply> {
      const message = raw.slice(0, MAX_MESSAGE_LENGTH).trim();
      if (!message) {
        return { kind: 'fallback', responder: 'safety', text: 'Type a question and I’ll do my best to help.' };
      }

      const emergency = detectEmergency(message);
      if (emergency) return emergencyReply(emergency);
      if (isGasOrElectricsDiy(message)) return diyRefusal();
      if (isConcern(message)) return concernReply();
      if (asksIfHuman(message)) return notAPersonReply();

      let reply: AssistantReply;
      try {
        reply = await responder.respond(message, ctx);
      } catch {
        return {
          kind: 'fallback',
          responder: 'safety',
          text: 'Sorry, I can’t answer right now. Please try again in a moment. In an emergency call 999.',
        };
      }

      if (answerBreaksRules(reply.text)) {
        return {
          kind: 'refusal',
          responder: 'safety',
          text: 'I can’t help with that over chat. For gas or electrical work, use Report a problem so a qualified, verified tradesperson can help.',
        };
      }
      return reply;
    },
  };
}
