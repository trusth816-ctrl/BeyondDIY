import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, Card, Chip, LinkText } from '@/components/ui';
import { formatBps, formatPence } from '@/lib/money';
import type { MyPlan } from './api';
import { PERIOD_LABEL } from './pricing';

export function planPriceLine(p: MyPlan): string {
  if (p.onOffer) return `Free until ${p.periodEnd ? new Date(p.periodEnd).toLocaleDateString('en-GB') : 'the offer ends'} (launch offer)`;
  if (p.monthlyPence === 0) return 'Free';
  const every = p.months === 1 ? 'a month' : `every ${PERIOD_LABEL[p.period].toLowerCase()}`;
  return `${formatPence(p.periodTotalPence)} ${every}${p.discountBps > 0 ? ` (${formatBps(p.discountBps)} off)` : ''}`;
}

function limit(used: number, max: number | null, noun: string): string {
  return max == null ? `${used} ${noun} (no limit)` : `${used} of ${max} ${noun}`;
}

/** Current plan, price and how much of it is used. */
export function PlanSummary({ plan, compact }: { plan: MyPlan; compact?: boolean }) {
  return (
    <Card animate={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <AppText variant="bodyBold" style={{ flex: 1 }}>
          {plan.planName} plan
        </AppText>
        <Chip label={plan.onOffer ? 'Offer' : plan.monthlyPence === 0 ? 'Free' : 'Paid'} tone={plan.onOffer ? 'attention' : 'teal'} />
      </View>
      <AppText variant="small">{planPriceLine(plan)}</AppText>
      <AppText variant="small">
        {limit(plan.propertiesUsed, plan.propertyMax, 'properties')}
        {plan.extraProperties > 0 && plan.extraPropertyPence != null ? ` · ${plan.extraProperties} extra at ${formatPence(plan.extraPropertyPence)} each` : ''}
      </AppText>
      {plan.agencyPaidProperties > 0 ? (
        <AppText variant="small">
          + {plan.agencyPaidProperties} paid for by your manager’s agency
        </AppText>
      ) : null}
      {plan.kind === 'landlord' ? <AppText variant="small">{limit(plan.managersUsed, plan.managerLimit, 'managers')}</AppText> : null}
      {compact ? <LinkText label="See or change your plan" onPress={() => router.push('/plan')} /> : null}
    </Card>
  );
}
