/**
 * The demo responder: fixed, checked answers chosen by matching words.
 * Nothing leaves the phone or Supabase. Answers about Northern Ireland rules are
 * general information, not legal advice, and say so.
 */
import { normalise } from './safety';
import type { AssistantContext, AssistantReply, AssistantRole, ReplyAction, Responder } from './types';

type Answer = string | ((ctx: AssistantContext) => string);

type Intent = {
  id: string;
  patterns: RegExp[];
  /** Role-specific answers; 'default' is used for any other role. */
  answers: Partial<Record<AssistantRole | 'landlord_side' | 'trade_side', Answer>> & { default: Answer };
  actions?: ReplyAction[];
};

const LANDLORD_SIDE: AssistantRole[] = ['owner', 'manager', 'homeowner', 'team_member'];
const TRADE_SIDE: AssistantRole[] = ['tradesperson', 'worker'];

const NOT_LEGAL_ADVICE = ' This is general information, not legal advice. Please check with the council or a solicitor.';

export const INTENTS: Intent[] = [
  {
    id: 'greeting',
    patterns: [/^(hi|hello|hey|hiya|good (morning|afternoon|evening))\b/],
    answers: {
      default: (c) =>
        `Hi${c.firstName ? ` ${c.firstName}` : ''}! I’m the Beyond DIY assistant, an automated helper, not a person. I can help with using the app, jobs and payments. What would you like to know?`,
    },
  },
  {
    id: 'thanks',
    patterns: [/^(thanks|thank you|cheers|ta|great|perfect|ok thanks)\b/],
    answers: { default: 'You’re welcome. Is there anything else I can help with?' },
  },
  {
    id: 'what_is',
    patterns: [/(what is|what's|tell me about|how does) (beyond diy|this app|the app)/, /\bhow (does|do) (it|this) work\b/],
    answers: {
      default:
        'Beyond DIY connects landlords, homeowners and tenants in Northern Ireland with verified tradespeople. You report a problem, the landlord approves it, and the closest verified tradesperson is alerted. Prices are approved before any work, and payment is held by our payment provider until the job is done.',
    },
  },
  {
    id: 'report',
    patterns: [/(report|log|raise) (a |an )?(problem|issue|repair|fault)/, /something (is )?(broken|not working)/, /\b(leaks?|leaking|drip(ping)?|blocked|broken|not working|no hot water|no heating)\b/],
    answers: {
      tenant:
        'Tap Report on the bottom bar, choose what kind of problem it is, describe it and add a photo. Your landlord approves the visit, unless it’s an emergency. You’ll see exactly who is coming and their job code.',
      landlord_side:
        'Open Issues and tap Report a problem, or approve the reports your tenants send. Once approved, the closest verified tradesperson is alerted for 15 seconds, then the next closest.',
      trade_side: 'Problems are reported by landlords, homeowners and tenants. When you’re the closest available verified tradesperson, a request appears under Jobs for 15 seconds.',
      default: 'Use Report a problem, choose a category, describe it and add a photo.',
    },
  },
  {
    id: 'approval',
    patterns: [/\b(approve|approval|waiting for (my )?landlord|go-?ahead)\b/],
    answers: {
      tenant: 'Your landlord approves each visit and every price. Emergencies don’t wait for approval: if it’s an emergency, call 999 or the Gas Emergency Line on 0800 002 001.',
      landlord_side: 'Open the report under Issues and tap Approve or Decline. You also approve every price: the service fee before the visit, and any parts after inspection.',
      default: 'The landlord approves each job and every price before work goes ahead.',
    },
  },
  {
    id: 'quote',
    patterns: [/\b(quotes?|prices?|costs?|how much|service fees?|parts?|accept and pay|pay)\b/, /(approve|accept) (a |the )?quote/],
    answers: {
      landlord_side:
        'Open the job, review the quote, then tap Accept and pay. Beyond DIY’s commission is shown as a separate line added on top (for example £80.00 + 8% = £86.40). Your money is held by the payment provider until the job is done. Parts are quoted separately after inspection.',
      trade_side:
        'Send a service fee quote after accepting a job, then an itemised parts quote after inspecting. You receive your full price. Beyond DIY’s commission is added on top for the customer, never taken from you.',
      tenant: 'Your landlord handles all prices and payments. Tenants never pay through the app.',
      default: 'Prices are approved by the landlord before work. Commission is added on top as a separate line.',
    },
  },
  {
    id: 'payment_where',
    patterns: [/(where is|when (do|will) i get) (my )?(payment|money|payout)/, /\bpayouts?\b/],
    answers: {
      trade_side:
        'Parts are paid to you once the supplier invoice is uploaded. Your service fee is released when you close the job with the required photos and documents. Payouts are shown under Payouts.',
      landlord_side: 'Your payment is held by the payment provider (not by Beyond DIY) and released to the tradesperson when the job is closed with evidence.',
      default: 'Payments are held by the payment provider until the job is closed with evidence.',
    },
  },
  {
    id: 'dispute',
    patterns: [/\b(dispute|disagree|can'?t agree|refund|cancel the job)\b/],
    answers: {
      default:
        'If you can’t agree after the visit and before the work, 35% of the service fee is kept (shared between the tradesperson and Beyond DIY) and everything else is refunded. For example: paid £86.40, kept £28.00, refunded £58.40. This rule is shown before you pay. Problems after the work are reviewed by our team.',
    },
  },
  {
    id: 'who_is_coming',
    patterns: [/(who is|who's) coming/, /\b(verified|vetted|checked|trust|background check|accessni)\b/, /let (them|him|her) in/],
    answers: {
      tenant:
        'Only people registered and verified on Beyond DIY may attend. You’ll see their name, photo and job code before they arrive. If anyone else turns up, don’t let them in and use Report a concern.',
      trade_side:
        'Only verified people may attend a job: ID and selfie, right to work, insurance, a basic AccessNI check and your trade registrations, all in date. Workers are verified separately.',
      default:
        'Every tradesperson is verified before going live: ID, right to work, insurance, a basic AccessNI check and trade registrations. Tenants see the name, photo and job code of whoever is coming.',
    },
  },
  {
    id: 'invite',
    patterns: [/\b(invites?|invite code|code|join (my|a|the) home|add (a )?tenants?)\b/],
    answers: {
      tenant: 'Your landlord gives you an 8-character code. It works once and lasts 7 days. Enter it on the Join your home screen. No ID or immigration documents are needed.',
      landlord_side:
        'Open the property, tap Invite a tenant, choose the room and start date, and share the 8-character code. It works once and expires in 7 days. (Tenant invites in the app arrive in Part 4.)',
      default: 'Tenants join with an 8-character code from their landlord. It works once and expires in 7 days.',
    },
  },
  {
    id: 'hmo',
    patterns: [/\b(hmo|house in multiple occupation|shared house|let(ting)? rooms|licen[cs]e)\b/],
    answers: {
      landlord_side:
        'In Northern Ireland a property may be an HMO when 3 or more people from more than 2 households live there as their main home and rent is paid. Beyond DIY prompts you to check when that happens. HMO tools in the app are optional, but a council licence may still be needed. Check with the NI HMO Unit.' +
        NOT_LEGAL_ADVICE,
      default: 'HMO licensing is handled by the NI HMO Unit. Landlords can turn on optional HMO tools in the app.',
    },
  },
  {
    id: 'alarms',
    patterns: [/\b(smoke alarm|heat alarm|co alarm|carbon monoxide alarm|alarms?|detector)\b/],
    answers: {
      landlord_side:
        'For private tenancies in Northern Ireland, landlords must fit smoke, heat and carbon monoxide alarms. Smoke and heat alarms must be interlinked; CO alarms can stand alone. Replace alarms before their expiry date. The app lets you record each alarm and its expiry.' +
        NOT_LEGAL_ADVICE,
      tenant: 'If an alarm is beeping or not working, report it to your landlord through Report a problem. If a carbon monoxide or smoke alarm is going off, treat it as an emergency: get out and call 999.',
      default: 'Smoke, heat and carbon monoxide alarms keep homes safe. If one is going off, get out and call 999.',
    },
  },
  {
    id: 'compliance',
    patterns: [/\b(eicr|electrical (safety )?(check|certificate)|gas safety (check|record|certificate)|cp12|landlord registration|epc)\b/],
    answers: {
      landlord_side:
        'In Northern Ireland: the electrical installation in a private let must be inspected at least every 5 years (EICR); gas appliances need an annual safety check by a Gas Safe engineer; and landlord registration lasts 3 years. You can record certificates and expiry dates in the app, and book a verified tradesperson for checks.' +
        NOT_LEGAL_ADVICE,
      default: 'Landlords keep gas safety records, electrical inspection reports (EICR) and their landlord registration in date.',
    },
  },
  {
    id: 'verification_trade',
    patterns: [/(get|become|how (do|long) .*) verified/, /\b(get|getting) verified\b/, /\b(gas safe|niceic|napit|oftec|f-?gas|insurance|right to work|share code)\b/],
    answers: {
      trade_side:
        'Open Verify and upload: ID and selfie, right to work (share code), insurance, a basic AccessNI check result, and your trade registrations. Gas Safe is legally required for gas work, and F-gas for heat pumps and air conditioning. NICEIC or NAPIT (electrical) and OFTEC (oil) are Beyond DIY standards. Nobody goes live until everything is verified and in date.',
      default: 'Tradespeople are verified by our team before they can receive jobs.',
    },
  },
  {
    id: 'pets',
    patterns: [/\b(pet|pets|dog|cat)\b/],
    answers: {
      tenant: 'If your landlord allows pets, you can add them in About your stay. If not, the option is hidden.',
      landlord_side: 'Set whether pets are allowed, and any conditions, in the property details. Tenants can only add pets where you allow them.',
      default: 'Pet rules are set by the landlord for each property.',
    },
  },
  {
    id: 'emergency_info',
    patterns: [/\bemergenc(y|ies)\b/, /\b999\b/],
    answers: {
      default:
        'In an emergency call 999. If you smell gas, leave and call the Gas Emergency Line on 0800 002 001. For danger from the electricity supply, call NIE Networks on 03457 643 643.',
    },
    actions: [
      { type: 'call', label: 'Call 999', number: '999' },
      { type: 'call', label: 'Gas Emergency 0800 002 001', number: '0800002001' },
    ],
  },
  {
    id: 'privacy',
    patterns: [/\b(privacy|my data|personal data|gdpr|delete (my )?(account|data)|chat history)\b/],
    answers: {
      default:
        'Your data is stored in the UK and only shared with the people on your job. Chat messages are kept for 90 days. You can delete this chat at any time from the menu on this screen, and ask us to delete your account from the Account screen.',
    },
  },
  {
    id: 'account',
    patterns: [/\b(password|sign in|log ?in|email|change my name|account)\b/],
    answers: {
      default:
        'To reset your password, choose Forgot your password? on the sign-in screen and enter the code we email you. Your account details are under Account (the person icon).',
    },
  },
  {
    id: 'radiator',
    patterns: [/\bradiator\b/, /\bheating (is )?(off|cold|not working)\b/],
    answers: {
      tenant: 'Check the heating is switched on and the radiator valve is open. If it’s still cold, use Report a problem and choose Heating. Your landlord will arrange a verified engineer.',
      default: 'If heating isn’t working, report it under Heating. The right engineer (oil, gas or electric) is chosen from the property’s heating type.',
    },
  },
];

const FALLBACK_TOPICS = 'reporting a problem, quotes and payments, who is coming, invite codes, HMO checks and safety';

function pickAnswer(intent: Intent, ctx: AssistantContext): string {
  const a = intent.answers;
  const chosen =
    a[ctx.role] ??
    (LANDLORD_SIDE.includes(ctx.role) ? a.landlord_side : undefined) ??
    (TRADE_SIDE.includes(ctx.role) ? a.trade_side : undefined) ??
    a.default;
  return typeof chosen === 'function' ? chosen(ctx) : chosen;
}

/** Finds the best matching intent (most matching patterns, earliest in the list wins ties). */
export function matchIntent(message: string): Intent | null {
  const t = normalise(message);
  let best: Intent | null = null;
  let bestScore = 0;
  for (const intent of INTENTS) {
    const score = intent.patterns.reduce((s, p) => (p.test(t) ? s + 1 : s), 0);
    if (score > bestScore) {
      best = intent;
      bestScore = score;
    }
  }
  return best;
}

export class ScriptedResponder implements Responder {
  readonly name = 'scripted' as const;

  async respond(message: string, ctx: AssistantContext): Promise<AssistantReply> {
    const intent = matchIntent(message);
    if (!intent) {
      return {
        kind: 'fallback',
        responder: 'scripted',
        text: `Sorry, I don’t have an answer for that yet. I can help with ${FALLBACK_TOPICS}. For anything else, contact our team.`,
      };
    }
    return { kind: 'answer', responder: 'scripted', text: pickAnswer(intent, ctx), actions: intent.actions };
  }
}

/** Suggestion chips shown under the greeting, by role. */
export function suggestionsFor(role: AssistantRole): string[] {
  if (role === 'tenant') return ['How do I report a problem?', 'Who is coming?', 'What counts as an emergency?'];
  if (TRADE_SIDE.includes(role)) return ['How do I get verified?', 'Where is my payment?', 'How do quotes work?'];
  return ['How do I approve a quote?', 'Add a tenant', 'Do I need an HMO licence?', 'Where is my payment?'];
}
