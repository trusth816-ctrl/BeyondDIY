/**
 * Shared types for the help assistant. This folder has NO React Native imports,
 * so the rules can be tested on their own (npm run test:assistant).
 */

export type AssistantRole =
  | 'owner'
  | 'manager'
  | 'tenant'
  | 'homeowner'
  | 'tradesperson'
  | 'worker'
  | 'team_member'
  | 'admin';

export type AssistantContext = {
  role: AssistantRole;
  firstName: string;
  /** The last few lines of this chat, so the AI understands follow-up questions (Part 12e). */
  history?: { role: 'user' | 'assistant'; text: string }[];
};

export type EmergencyKind = 'gas' | 'carbon_monoxide' | 'fire_smoke' | 'sparks' | 'flooding_electrics';

export type ReplyAction =
  | { type: 'call'; label: string; number: string }
  | { type: 'navigate'; label: string; href: string };

export type ReplyKind = 'answer' | 'emergency' | 'refusal' | 'concern' | 'fallback';

export type AssistantReply = {
  kind: ReplyKind;
  text: string;
  emergencyKind?: EmergencyKind;
  actions?: ReplyAction[];
  /** Which responder produced it: 'model' = real AI (Part 12e), 'scripted' = fixed answers, 'safety' = safety rules. */
  responder: 'scripted' | 'model' | 'safety';
};

/**
 * Anything that can answer a question. Swap the scripted one for a real model
 * later WITHOUT touching the safety rules or the chat screen.
 */
export interface Responder {
  readonly name: 'scripted' | 'model';
  respond(message: string, context: AssistantContext): Promise<AssistantReply>;
}
