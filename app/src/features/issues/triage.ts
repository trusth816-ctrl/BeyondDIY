/**
 * Checks a report before it is sent: emergency, urgency, the likely category
 * and safe "try this first" tips. These are fixed rules (no AI model), so the
 * result is predictable and testable. The database runs the same emergency
 * rules again when the report is saved, so the app can never under-report one.
 * No React Native imports here, so it can be tested on its own.
 */
import { detectEmergency, normalise } from '../assistant/safety';
import type { EmergencyKind } from '../assistant/types';

export type CategoryCode =
  | 'plumbing'
  | 'electrical'
  | 'gas'
  | 'heating'
  | 'oil_heating'
  | 'roofing'
  | 'carpentry'
  | 'painting'
  | 'flooring'
  | 'damp_mould'
  | 'drainage'
  | 'locks_security'
  | 'appliances'
  | 'not_sure';

export const CATEGORY_LABELS: Record<CategoryCode, string> = {
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  gas: 'Gas',
  heating: 'Heating',
  oil_heating: 'Oil heating',
  roofing: 'Roofing',
  carpentry: 'Carpentry',
  painting: 'Painting',
  flooring: 'Flooring',
  damp_mould: 'Damp and mould',
  drainage: 'Drainage',
  locks_security: 'Locks and security',
  appliances: 'Appliances',
  not_sure: 'Not sure',
};

/** Shown first on step 1 (matches the design); the rest sit behind "More". */
export const MAIN_CATEGORIES: CategoryCode[] = ['plumbing', 'electrical', 'gas', 'heating', 'roofing', 'carpentry', 'painting', 'flooring', 'not_sure'];
export const MORE_CATEGORIES: CategoryCode[] = ['oil_heating', 'damp_mould', 'drainage', 'locks_security', 'appliances'];

export const MIN_DESCRIPTION = 5;
export const MAX_DESCRIPTION = 2000;
export const MAX_PHOTOS = 6;

export type Triage = {
  emergencyKind: EmergencyKind | null;
  urgent: boolean;
  /** The category the report will be sent with (emergencies go to the right trade). */
  category: CategoryCode;
  /** Set when the words suggest a different category from the one picked. */
  suggestedCategory: CategoryCode | null;
  tips: string[];
  /** Always shown for gas and electrical work. */
  safetyLine: string | null;
};

/** Same rule as private.detect_urgent in the database. */
export function detectUrgent(text: string): boolean {
  return /((heating )?oil (leak|spill|smell)|leaking oil|oil tank leak)/.test(normalise(text));
}

const URGENT_WORDS = /(no (heat|heating|hot water|water|power|electric)|burst|pouring|gushing|can'?t lock|won'?t lock|broken (front|back) door|locked out|ceiling (is )?(bulging|sagging|coming down)|toilet (won'?t|doesn'?t) flush|only toilet)/;

/** Words that point to a category, checked in order. Gas and electrical first. */
const HINTS: [CategoryCode, RegExp][] = [
  ['gas', /(\bgas\b|boiler pilot|gas (hob|cooker|meter|fire))/],
  ['electrical', /(socket|fuse|trip(ped|s)? (switch|out)|consumer unit|light (switch|fitting)|no power|electric(s|al)?\b|wiring)/],
  ['oil_heating', /(oil (tank|boiler|leak)|kerosene)/],
  ['heating', /(boiler|radiator|no heat|heating|thermostat)/],
  ['drainage', /(drain|blocked (toilet|sink|shower|bath)|(toilet|sink|shower|bath) (is |keeps )?(getting )?blocked|sewage)/],
  ['plumbing', /(leak|drip|pipe|tap|toilet|cistern|shower|water pressure|no water|burst)/],
  ['damp_mould', /(mould|mold|damp|condensation|black spots)/],
  ['roofing', /(roof|slate|tile(s)? (off|missing)|gutter|ceiling stain)/],
  ['locks_security', /(lock|key|door won'?t (lock|close)|window lock)/],
  ['appliances', /(washing machine|dishwasher|fridge|freezer|oven|cooker|tumble dryer|extractor)/],
  ['carpentry', /(door|window|cupboard|hinge|skirting|banister|stair)/],
  ['flooring', /(floor|carpet|laminate|floorboard|vinyl)/],
  ['painting', /(paint|peeling|wallpaper|decorat)/],
];

export function guessCategory(text: string): CategoryCode | null {
  const t = normalise(text);
  for (const [code, re] of HINTS) if (re.test(t)) return code;
  return null;
}

const TIPS: Partial<Record<CategoryCode, string[]>> = {
  plumbing: ['Place a bowl or towel under the leak.', 'Turn off the water at the isolation valve under the sink, or at the main stopcock (often under the kitchen sink).'],
  drainage: ['Stop using the blocked sink, shower or toilet.', 'Don’t use chemical drain cleaners: they can damage pipes and harm the person who fixes it.'],
  heating: ['Check the thermostat is on and set above room temperature.', 'Check the boiler or heat pump display for an error code and note it in your report.'],
  oil_heating: ['Note the oil gauge level on the tank.', 'If oil is leaking, keep it away from drains and watercourses, and don’t smoke nearby.'],
  damp_mould: ['Open windows for a short time each day and use extractor fans when cooking or showering.', 'Take a photo of the worst area so the tradesperson can see how big it is.'],
  roofing: ['Put a bucket under any drip and move belongings away.', 'Don’t go on the roof or up a ladder yourself.'],
  locks_security: ['If your home can’t be secured overnight, mark the report as urgent.', 'If you feel unsafe, call 999.'],
  appliances: ['Switch the appliance off at the wall if it’s safe to reach the plug.', 'Note the make and model (often on a sticker inside the door).'],
  carpentry: ['Take a photo showing the whole door, window or unit as well as the close-up.'],
  flooring: ['Mark or cover the damaged area so no one trips.'],
  painting: ['Take a photo of the whole wall or ceiling as well as the close-up.'],
};

const GAS_ELEC_LINE = 'Never attempt gas or mains electrics yourself.';

export function triage(picked: CategoryCode, description: string, flaggedEmergency = false): Triage {
  const emergencyKind = detectEmergency(description);
  const guess = guessCategory(description);
  let category: CategoryCode = picked;
  if (emergencyKind === 'gas' || emergencyKind === 'carbon_monoxide') category = 'gas';
  else if (emergencyKind === 'sparks' || emergencyKind === 'flooding_electrics') category = 'electrical';

  const isEmergency = emergencyKind !== null || flaggedEmergency;
  const urgent = !isEmergency && (detectUrgent(description) || URGENT_WORDS.test(normalise(description)));
  const suggestedCategory = !isEmergency && guess && guess !== category ? guess : null;
  const gasOrElec = category === 'gas' || category === 'electrical' || suggestedCategory === 'gas' || suggestedCategory === 'electrical';

  return {
    emergencyKind,
    urgent,
    category,
    suggestedCategory,
    // No home tips for emergencies, gas or electrics: the only advice is to stay safe.
    tips: isEmergency || gasOrElec ? [] : (TIPS[category] ?? []),
    safetyLine: gasOrElec || isEmergency ? GAS_ELEC_LINE : null,
  };
}

export function descriptionError(text: string): string | null {
  const t = text.trim();
  if (t.length < MIN_DESCRIPTION) return 'Tell us a little more about the problem.';
  if (t.length > MAX_DESCRIPTION) return `Please keep it under ${MAX_DESCRIPTION} characters.`;
  return null;
}

/** Plain-English step for the timeline from the report and job status. */
export type StepState = 'done' | 'now' | 'next' | 'stopped';
export type TimelineStep = { title: string; detail?: string; state: StepState };

export function timeline(input: {
  status: 'awaiting_approval' | 'approved' | 'declined' | 'cancelled';
  isEmergency: boolean;
  jobStatus: string | null;
  reportedAt: string;
  declineReason: string | null;
  byLandlordSide: boolean;
  triageOutcome?: string | null;
}): TimelineStep[] {
  const steps: TimelineStep[] = [{ title: 'Reported', detail: input.reportedAt, state: 'done' }];

  if (input.status === 'cancelled') return [...steps, { title: 'Cancelled', detail: 'This report was cancelled.', state: 'stopped' }];
  if (input.status === 'declined')
    return [...steps, { title: input.byLandlordSide ? 'Declined' : 'Declined by your landlord', detail: input.declineReason ?? 'No reason was given.', state: 'stopped' }];

  if (input.status === 'awaiting_approval') {
    steps.push(
      input.byLandlordSide
        ? { title: 'Waiting for your approval', detail: 'Nobody is sent until you approve.', state: 'now' }
        : { title: 'Waiting for your landlord', detail: 'They approve the job before anyone is sent.', state: 'now' },
    );
  } else if (!input.byLandlordSide && !input.isEmergency) {
    steps.push({ title: 'Approved', state: 'done' });
  } else if (input.isEmergency) {
    steps.push({ title: 'Emergency: sent straight away', state: 'done' });
  }

  const j = input.jobStatus;
  const triage = input.triageOutcome ?? null;
  const finding = j === 'dispatching' || j === 'needs_category' || j === 'no_tradesperson';
  const findingDetail =
    j === 'needs_category'
      ? 'Your landlord needs to choose the type of work.'
      : j === 'no_tradesperson'
        ? 'No verified tradesperson is free yet. We’ll keep trying.'
        : 'Alerting the nearest verified tradesperson.';
  const working = ['accepted', 'service_fee_quoted', 'service_fee_held', 'parts_quoted', 'parts_accepted', 'video_fix_pending', 'closed', 'settled_by_dispute_rule'];
  const quoteDone = ['service_fee_held', 'parts_quoted', 'parts_accepted', 'closed', 'settled_by_dispute_rule'];

  steps.push({
    title: finding || !j ? 'Finding a tradesperson' : 'Tradesperson accepted',
    detail: finding ? findingDetail : undefined,
    state: !j ? 'next' : finding ? 'now' : working.includes(j) ? 'done' : 'next',
  });

  // Video call before any quote.
  steps.push({
    title: 'Video call with the tradesperson',
    detail: triage ? undefined : 'They check the problem with you on a video call before any visit or price.',
    state: triage ? 'done' : j === 'accepted' ? 'now' : 'next',
  });

  // Fixed on the call.
  if (triage === 'fixed_on_call' && (j === 'video_fix_pending' || j === 'closed')) {
    steps.push({
      title: j === 'closed' ? 'Fixed on the video call' : 'Fixed on the video call? Please confirm',
      state: j === 'closed' ? 'done' : 'now',
    });
    return steps;
  }

  // Couldn't agree: the job ended before the work, so the problem isn't fixed.
  if (j === 'settled_by_dispute_rule') {
    steps.push({ title: 'Quote from the tradesperson', state: 'done' });
    steps.push({
      title: 'Ended before the work: not fixed yet',
      detail: input.byLandlordSide
        ? 'You and the tradesperson couldn’t agree after the visit. You can find another tradesperson.'
        : 'Your landlord and the tradesperson couldn’t agree after the visit, so the problem isn’t fixed yet. You can ask your landlord again.',
      state: 'stopped',
    });
    return steps;
  }

  steps.push({
    title: 'Quote from the tradesperson',
    detail: input.byLandlordSide ? 'You accept or decline every price.' : 'Your landlord accepts or declines it.',
    state: j && quoteDone.includes(j) ? 'done' : (j === 'accepted' && triage) || j === 'service_fee_quoted' ? 'now' : 'next',
  });
  steps.push({
    title: 'Visit and repair',
    detail: input.status === 'awaiting_approval' && !input.isEmergency ? 'Emergencies skip approval and go out straight away.' : undefined,
    state: j === 'closed' ? 'done' : j === 'service_fee_held' || j === 'parts_quoted' || j === 'parts_accepted' ? 'now' : 'next',
  });
  if (j === 'cancelled') steps.push({ title: 'Job cancelled', state: 'stopped' });
  return steps;
}
