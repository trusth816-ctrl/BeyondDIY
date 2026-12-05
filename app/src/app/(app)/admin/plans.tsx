import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { ListStates } from '@/features/lists';
import { loadAdminPlans, loadOverview, type AdminPlan } from '@/features/plans/api';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';
import { formatBps, formatPence } from '@/lib/money';

function priceText(p: AdminPlan): string {
  if (p.audience === 'agency') return `${formatPence(p.perPropertyPence ?? 0)} per property, ${formatPence(p.minMonthlyPence ?? 0)} minimum`;
  if (p.monthlyPence == null) return 'Price agreed with customer';
  return p.monthlyPence === 0 ? 'Free' : `${formatPence(p.monthlyPence)} a month`;
}

function limitsText(p: AdminPlan): string {
  const parts: string[] = [];
  if (p.audience !== 'agency') parts.push(p.propertyMax == null ? 'no property limit' : `up to ${p.propertyMax} properties`);
  if (p.extraPropertyPence != null) parts.push(`then ${formatPence(p.extraPropertyPence)} each`);
  if (p.audience === 'landlord') parts.push(p.managerLimit == null ? 'unlimited managers' : `${p.managerLimit} ${p.managerLimit === 1 ? 'manager' : 'managers'}`);
  parts.push(p.commissionBps == null ? 'default commission' : `${formatBps(p.commissionBps)} commission`);
  return parts.join(' · ');
}

export default function AdminPlans() {
  const q = useQuery(loadAdminPlans);
  const o = useQuery(loadOverview);
  return (
    <Screen
      title="Plans"
      subtitle="Beyond DIY admin"
      refreshing={q.loading}
      onRefresh={() => {
        q.reload();
        o.reload();
      }}
      headerRight={<AccountButton />}>
      {o.data ? (
        <Card animate={false}>
          <AppText variant="bodyBold">Today</AppText>
          <AppText variant="small">
            {o.data.organisations} landlord and homeowner accounts · {o.data.paying} paying · {o.data.onOffer} on an offer · {o.data.agencies} agencies
          </AppText>
          <AppText variant="small">About {formatPence(o.data.monthlyRevenuePence)} a month from subscriptions (excludes agencies and extras)</AppText>
        </Card>
      ) : null}
      <SectionTitle hint="Tap a plan to change it. New prices apply to new sign-ups.">All plans</SectionTitle>
      <ListStates q={q} empty={{ title: 'No plans', message: 'Add your first plan.', icon: 'pricetags-outline' }}>
        {(rows) =>
          rows.map((p) => (
            <Pressable
              key={p.code}
              onPress={() => router.push({ pathname: '/admin-edit/plan/[code]', params: { code: p.code } })}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}. Edit`}>
              <Card animate={false}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <AppText variant="bodyBold" style={{ flex: 1 }}>
                    {p.name}
                  </AppText>
                  <Chip label={p.isActive ? `${p.subscribers} on it` : 'Off'} tone={p.isActive ? 'teal' : 'grey'} />
                </View>
                <AppText variant="small">
                  {p.audience === 'landlord' ? 'Landlords' : p.audience === 'homeowner' ? 'Homeowners' : 'Agencies'} · {priceText(p)}
                </AppText>
                <AppText variant="small">{limitsText(p)}</AppText>
              </Card>
            </Pressable>
          ))
        }
      </ListStates>
      <Button label="Add a plan" icon="add" kind="secondary" onPress={() => router.push({ pathname: '/admin-edit/plan/[code]', params: { code: 'new' } })} />
    </Screen>
  );
}
