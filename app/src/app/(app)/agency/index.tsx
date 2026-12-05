import { useState } from 'react';
import { View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { cancelAgencyPlan, chooseAgencyPlan, loadCatalogue, loadMyAgency } from '@/features/plans/api';
import { PeriodPicker } from '@/features/plans/period-picker';
import { agencyMonthly, PERIOD_LABEL, periodTotal, type Period } from '@/features/plans/pricing';
import { useQuery } from '@/hooks/use-query';
import { Alert } from '@/lib/alert';
import { friendlyError } from '@/lib/errors';
import { formatBps, formatPence } from '@/lib/money';

/** Managers: the Agency plan. The agency pays per property and its landlords use Beyond DIY free. */
export default function AgencyScreen() {
  const q = useQuery(async () => {
    const [me, cat] = await Promise.all([loadMyAgency(), loadCatalogue()]);
    return { me, plan: cat.plans.find((p) => p.audience === 'agency') ?? null, discounts: cat.discounts };
  });
  const [period, setPeriod] = useState<Period>('monthly');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Agency plan" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Agency plan" back>
        <ErrorState message={q.error ?? 'This isn’t available.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const { me, plan, discounts } = q.data;
  const live = me.status !== 'none';
  const d = discounts.find((x) => x.period === period) ?? { months: 1, discountBps: 0 };
  const per = plan?.perPropertyPence ?? me.perPropertyPence;
  const min = plan?.minMonthlyPence ?? me.minMonthlyPence;
  const monthly = agencyMonthly(me.propertiesCovered, per, min);
  const total = periodTotal(monthly, d.months, d.discountBps);

  function run(fn: () => Promise<void>, ok: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    fn()
      .then(() => {
        setDone(ok);
        q.reload();
      })
      .catch((e: unknown) => setError(friendlyError(e, 'That didn’t work. Please try again.')))
      .finally(() => setBusy(false));
  }

  function start() {
    Alert.alert(
      'Start the Agency plan?',
      `${formatPence(total)} for ${d.months === 1 ? 'the first month' : `${d.months} months`}, based on ${me.propertiesCovered} ${
        me.propertiesCovered === 1 ? 'property' : 'properties'
      } today. In this demo no payment is taken.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Start', onPress: () => run(() => chooseAgencyPlan(period), '✓ Agency plan started. Your landlords’ properties are now covered by you.') },
      ],
    );
  }

  function stop() {
    Alert.alert('End the Agency plan?', 'Your landlords’ own plans will count their properties again straight away.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'End plan', style: 'destructive', onPress: () => run(cancelAgencyPlan, 'The Agency plan has ended.') },
    ]);
  }

  return (
    <Screen title="Agency plan" subtitle="For letting agents and managers" back refreshing={q.loading} onRefresh={q.reload}>
      {error ? <Banner text={error} /> : null}
      {done ? <Banner tone="verified" text={done} /> : null}

      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText variant="bodyBold" style={{ flex: 1 }}>
            {live ? 'Your Agency plan' : 'How it works'}
          </AppText>
          <Chip label={live ? 'Active' : 'Not started'} tone={live ? 'verified' : 'attention'} />
        </View>
        <AppText>
          {formatPence(per)} per property a month, {formatPence(min)} minimum. The landlords you cover use Beyond DIY free.
        </AppText>
        {live ? (
          <>
            <AppText variant="small">
              Covering {me.propertiesCovered} {me.propertiesCovered === 1 ? 'property' : 'properties'}: {formatPence(me.monthlyPence)} a month
            </AppText>
            <AppText variant="small">
              {formatPence(me.periodTotalPence)} {me.months === 1 ? 'a month' : `every ${PERIOD_LABEL[me.period].toLowerCase()}`}
              {me.discountBps > 0 ? ` (${formatBps(me.discountBps)} off)` : ''}
              {me.periodEnd ? ` · renews ${new Date(me.periodEnd).toLocaleDateString('en-GB')}` : ''}
            </AppText>
          </>
        ) : (
          <AppText variant="small">
            You manage {me.propertiesCovered} {me.propertiesCovered === 1 ? 'property' : 'properties'} today: {formatPence(monthly)} a month.
          </AppText>
        )}
      </Card>
      <Banner tone="tint" text="Payments aren’t switched on in this demo version. Starting the plan doesn’t charge you." />

      {live ? (
        <>
          <AppText variant="small" style={{ marginTop: 8 }}>
            Choose which landlords you pay for on each landlord’s page (Landlords tab). A property is paid for by its landlord or by you, never both.
          </AppText>
          <Button label="End the Agency plan" kind="danger" onPress={stop} loading={busy} />
        </>
      ) : (
        <>
          <SectionTitle>Start</SectionTitle>
          <PeriodPicker discounts={discounts} value={period} onChange={setPeriod} />
          <Card animate={false}>
            <AppText variant="bodyBold">
              {formatPence(total)} {d.months === 1 ? 'a month' : `for ${d.months} months`}
            </AppText>
            <AppText variant="small">At first it covers every landlord you manage for. You can switch any of them back to paying themselves.</AppText>
            <Button label="Start the Agency plan" onPress={start} loading={busy} disabled={!plan} />
          </Card>
        </>
      )}
    </Screen>
  );
}
