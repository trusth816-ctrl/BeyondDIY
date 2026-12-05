import { useState } from 'react';
import { Linking, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, TextField } from '@/components/ui';
import { choosePlan, loadCatalogue, loadMyPlan, type Plan } from '@/features/plans/api';
import { PeriodPicker } from '@/features/plans/period-picker';
import { PlanSummary } from '@/features/plans/plan-summary';
import { PERIOD_LABEL, periodTotal, type Period } from '@/features/plans/pricing';
import { useQuery } from '@/hooks/use-query';
import { Alert } from '@/lib/alert';
import { friendlyError } from '@/lib/errors';
import { formatPence } from '@/lib/money';

function priceFor(p: Plan, months: number, discountBps: number): { main: string; sub: string | null } {
  if (p.monthlyPence == null) return { main: 'Price agreed with you', sub: null };
  if (p.monthlyPence === 0) return { main: 'Free', sub: null };
  if (months === 1) return { main: `${formatPence(p.monthlyPence)} a month`, sub: null };
  const total = periodTotal(p.monthlyPence, months, discountBps);
  return { main: `${formatPence(total)} for ${months} months`, sub: `Works out at ${formatPence(Math.round(total / months))} a month` };
}

function limits(p: Plan): string {
  const props = p.propertyMax == null ? 'Any number of properties' : `Up to ${p.propertyMax} ${p.propertyMax === 1 ? 'property' : 'properties'}`;
  const extra = p.extraPropertyPence != null ? `, then ${formatPence(p.extraPropertyPence)} a month each` : '';
  const mgr = p.audience === 'homeowner' ? '' : p.managerLimit == null ? ' · Unlimited managers' : ` · ${p.managerLimit} ${p.managerLimit === 1 ? 'manager' : 'managers'}`;
  return props + extra + mgr;
}

/** Owners and homeowners: see the current plan and choose another. */
export default function PlanScreen() {
  const q = useQuery(async () => {
    const [mine, cat] = await Promise.all([loadMyPlan(), loadCatalogue()]);
    return { mine, ...cat };
  });
  const [period, setPeriod] = useState<Period>('monthly');
  const [offer, setOffer] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Your plan" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Your plan" back>
        <ErrorState message={q.error ?? 'This isn’t available.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const { mine, plans, discounts } = q.data;
  const d = discounts.find((x) => x.period === period) ?? { months: 1, discountBps: 0, period: 'monthly' as Period };
  const visible = plans.filter((p) => p.audience === mine.kind);

  function confirm(p: Plan) {
    const price = priceFor(p, p.monthlyPence === 0 ? 1 : d.months, p.monthlyPence === 0 ? 0 : d.discountBps);
    const withOffer = offer.trim() !== '';
    Alert.alert(
      `Switch to ${p.name}?`,
      `${withOffer ? `Offer code ${offer.trim().toUpperCase()} will be applied if it’s valid.\n` : ''}${price.main}${
        p.monthlyPence ? ` (${PERIOD_LABEL[period].toLowerCase()})` : ''
      }. In this demo no payment is taken.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Choose ${p.name}`,
          onPress: () => {
            setBusy(p.code);
            setError(null);
            setDone(null);
            choosePlan(p.code, period, offer)
              .then(() => {
                setDone(`✓ You’re now on ${p.name}.`);
                setOffer('');
                q.reload();
              })
              .catch((e: unknown) => setError(friendlyError(e, 'The plan wasn’t changed. Please try again.')))
              .finally(() => setBusy(null));
          },
        },
      ],
    );
  }

  return (
    <Screen title="Your plan" subtitle="Change at any time" back refreshing={q.loading} onRefresh={q.reload}>
      {error ? <Banner text={error} /> : null}
      {done ? <Banner tone="verified" text={done} /> : null}
      <PlanSummary plan={mine} />
      <Banner tone="tint" text="Payments aren’t switched on in this demo version. Choosing a plan doesn’t charge you." />

      {!mine.isLead ? (
        <AppText variant="small" style={{ marginTop: 8 }}>
          Only the lead owner can change the plan.
        </AppText>
      ) : null}

      <SectionTitle>Plans</SectionTitle>
      {mine.kind === 'landlord' ? <PeriodPicker discounts={discounts} value={period} onChange={setPeriod} /> : null}

      {visible.map((p) => {
        const price = priceFor(p, d.months, d.discountBps);
        const current = p.code === mine.planCode;
        return (
          <Card key={p.code} animate={false}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <AppText variant="bodyBold" style={{ flex: 1 }}>
                {p.name}
              </AppText>
              {current ? <Chip label="Your plan" tone="navy" /> : null}
            </View>
            <AppText variant="bodyBold">{price.main}</AppText>
            {price.sub ? <AppText variant="small">{price.sub}</AppText> : null}
            {p.description ? <AppText variant="small">{p.description}</AppText> : null}
            <AppText variant="small">{limits(p)}</AppText>
            {p.features.map((f) => (
              <AppText key={f} variant="small">
                • {f}
              </AppText>
            ))}
            {p.isBespoke ? (
              <Button label="Talk to us" kind="secondary" onPress={() => void Linking.openURL('mailto:hello@example.com?subject=Beyond%20DIY%20custom%20plan')} />
            ) : !current && mine.isLead ? (
              <Button label={`Choose ${p.name}`} onPress={() => confirm(p)} loading={busy === p.code} />
            ) : null}
          </Card>
        );
      })}

      {mine.isLead && mine.kind === 'landlord' ? (
        <>
          <SectionTitle hint="Optional">Offer code</SectionTitle>
          <Card animate={false}>
            <TextField label="Offer code" value={offer} onChangeText={setOffer} autoCapitalize="characters" autoCorrect={false} maxLength={20} />
            <AppText variant="small">Type it here, then choose the plan the offer is for.</AppText>
          </Card>
        </>
      ) : null}
      <AppText variant="small" style={{ marginTop: 10 }}>
        If prices change, you keep your price until you change plan. We’ll tell you at least 30 days before any change to your plan.
      </AppText>
    </Screen>
  );
}
