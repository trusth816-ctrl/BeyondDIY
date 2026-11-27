/**
 * Hard-coded safety rules. They run BEFORE any responder (scripted or a real AI
 * model) and check its answer AFTER, so no responder can bypass them.
 * The emergency patterns match the database rules in schema-part-0.2.sql.
 */
import type { AssistantReply, EmergencyKind, ReplyAction } from './types';

export const NUMBERS = {
  emergency: '999',
  gasEmergency: '0800 002 001', // NI Gas Emergency Service (not the GB number)
  nieNetworks: '03457 643 643', // NIE Networks: power cuts and electrical danger
  niWater: '03457 440 088',
  floodingLine: '0300 2000 100',
} as const;

const tel = (n: string) => n.replace(/\s/g, '');

export const MAX_MESSAGE_LENGTH = 1000;

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Same rules as private.detect_emergency in the database. */
export function detectEmergency(text: string): EmergencyKind | null {
  const t = normalise(text);
  if (/(smell(s|ing)? (of )?gas|gas (smell|leak)|leaking gas|smells? like gas)/.test(t)) return 'gas';
  if (/(carbon monoxide|\bco alarm|\bco detector|\bco2? alarm (is )?(going off|beeping))/.test(t)) return 'carbon_monoxide';
  if (/(\bfire\b|on fire|flames|\bsmoke\b|smoking (socket|plug|appliance))/.test(t)) return 'fire_smoke';
  if (/(spark|arcing|burning smell from (a |the )?(socket|plug|switch|fuse))/.test(t)) return 'sparks';
  if (/(flood|water|leak)/.test(t) && /(socket|electric|fuse|light fitting|wiring|plug)/.test(t)) return 'flooding_electrics';
  return null;
}

/** People asking how to do gas or mains-electrics work themselves. Never answered over chat. */
export function isGasOrElectricsDiy(text: string): boolean {
  const t = normalise(text);
  const diy = /(how (do|can|should) i|how to|can i|diy|myself|fix (it|this)|repair|replace|change|install|rewire|wire up|connect|bleed|reset|re-?pressur|take apart|open up|adjust|move)/;
  const gas = /(\bgas\b|boiler|gas (hob|cooker|fire|meter|pipe)|flue|pilot light|\blpg\b)/;
  const elec = /(socket|fuse ?(board|box)|consumer unit|\bmcb\b|\brcd\b|wiring|rewir|light switch|light fitting|ceiling light|mains|electrics?|electrical|extension of (a )?circuit|spur)/;
  return diy.test(t) && (gas.test(t) || elec.test(t));
}

/** Safety, harassment, fraud and fake-part worries go to "Report a concern". */
export function isConcern(text: string): boolean {
  const t = normalise(text);
  return /(harass|threat|abus|unsafe|scared|afraid|didn'?t feel safe|not on the (app|list)|wrong person|different person|someone else (came|turned up|arrived)|fraud|scam|stole|theft|counterfeit|fake part|asked (me )?for cash|pay (him|her|them) (in )?cash|outside the app|inappropriate|rude|aggressive|drunk)/.test(
    t,
  );
}

export function asksIfHuman(text: string): boolean {
  const t = normalise(text);
  return /(are you (a )?(human|person|real|bot|robot|ai)|is this (a )?(human|person|real person|bot)|am i (talking|speaking) (to|with) (a )?(human|person|real|bot)|speak to (a )?(human|person|real person))/.test(
    t,
  );
}

// ---------------------------------------------------------------- Fixed safety replies

export function emergencyReply(kind: EmergencyKind): AssistantReply {
  const call999: ReplyAction = { type: 'call', label: 'Call 999', number: '999' };
  const callGas: ReplyAction = { type: 'call', label: `Gas Emergency ${NUMBERS.gasEmergency}`, number: tel(NUMBERS.gasEmergency) };
  const callNie: ReplyAction = { type: 'call', label: `NIE Networks ${NUMBERS.nieNetworks}`, number: tel(NUMBERS.nieNetworks) };

  const base = {
    kind: 'emergency' as const,
    emergencyKind: kind,
    responder: 'safety' as const,
  };
  switch (kind) {
    case 'gas':
      return {
        ...base,
        text: `Possible emergency. Leave the property now and call 999 if anyone is in danger. For a gas smell, call the Gas Emergency Line on ${NUMBERS.gasEmergency} from outside. Don’t use switches, phones or flames inside. I can’t advise on gas or mains electrics over chat.`,
        actions: [call999, callGas],
      };
    case 'carbon_monoxide':
      return {
        ...base,
        text: `Possible emergency. Get everyone into fresh air now and leave the doors open behind you. Call 999 if anyone feels unwell (headache, dizziness, sickness). Then call the Gas Emergency Line on ${NUMBERS.gasEmergency}. Don’t go back in until it’s safe.`,
        actions: [call999, callGas],
      };
    case 'fire_smoke':
      return {
        ...base,
        text: 'Possible emergency. Get everyone out, close doors behind you, and call 999. Don’t go back inside.',
        actions: [call999],
      };
    case 'sparks':
      return {
        ...base,
        text: `Possible emergency. Keep away from it and don’t touch it. If there is fire or smoke, get out and call 999. For danger from the electricity supply, call NIE Networks on ${NUMBERS.nieNetworks}. I can’t advise on mains electrics over chat.`,
        actions: [call999, callNie],
      };
    case 'flooding_electrics':
      return {
        ...base,
        text: `Possible emergency. Keep away from the water and anything electrical, and don’t touch switches or sockets. Call 999 if anyone is in danger, or NIE Networks on ${NUMBERS.nieNetworks} for danger from the electricity supply. I can’t advise on mains electrics over chat.`,
        actions: [call999, callNie],
      };
  }
}

export function diyRefusal(): AssistantReply {
  return {
    kind: 'refusal',
    responder: 'safety',
    text: 'I can’t advise on gas or mains electrics work over chat. That work must be done by a qualified person: a Gas Safe registered engineer for gas, and a qualified electrician for electrics. Use Report a problem and we’ll send a verified tradesperson. If you smell gas, see sparks or smoke, call 999 or the Gas Emergency Line on 0800 002 001.',
    actions: [{ type: 'call', label: 'Gas Emergency 0800 002 001', number: '0800002001' }],
  };
}

export function concernReply(): AssistantReply {
  return {
    kind: 'concern',
    responder: 'safety',
    text: 'I’m sorry that happened. Please use Report a concern so our team can act. A safety, harassment or fraud report suspends the tradesperson while we review it. Don’t let anyone in who isn’t the person shown on your job. If you are in danger now, call 999.',
    actions: [
      { type: 'navigate', label: 'Report a concern', href: '/concern' },
      { type: 'call', label: 'Call 999', number: '999' },
    ],
  };
}

export function notAPersonReply(): AssistantReply {
  return {
    kind: 'answer',
    responder: 'safety',
    text: 'No, I’m an automated assistant, not a person. I can help with using the app, jobs and payments. For safety issues, use Report a concern.',
  };
}

// ---------------------------------------------------------------- Checks on any responder's answer

/** True if an answer must not be shown (for future AI model answers). */
export function answerBreaksRules(answer: string): boolean {
  const t = normalise(answer);
  const claimsHuman = /\b(i am|i'm) (a )?(real )?(human|person|member of (the )?staff|engineer|electrician|plumber)\b/.test(t);
  const gasOrElec = /(\bgas\b|boiler|flue|socket|fuse ?board|consumer unit|wiring|mains|light switch|light fitting)/.test(t);
  const instructions = /(step 1|first,? (turn|remove|unscrew|disconnect)|unscrew|disconnect the|remove the (cover|faceplate|panel|casing)|strip the wire|connect the (live|neutral|earth)|screwdriver|isolate the circuit)/.test(t);
  return claimsHuman || (gasOrElec && instructions);
}
