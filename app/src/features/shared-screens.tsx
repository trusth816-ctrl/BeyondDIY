import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Banner, Button } from '@/components/ui';
import { loadIssues, loadProperties } from '@/features/data';
import { IssueCards, ListStates, PropertyCards } from '@/features/lists';
import { AccountPanel } from '@/features/account-panel';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { colors, MIN_TOUCH } from '@/theme/tokens';
import { loadOrgManagers, shortName, type OrgManager } from '@/features/managers/api';
import { loadMyPlan } from '@/features/plans/api';
import { PlanSummary } from '@/features/plans/plan-summary';

/** Top-right of each main screen: Report a concern (shield) and Account (person). */
export function AccountButton() {
  const { profile } = useAuth();
  const showConcern = profile?.account_type !== 'admin';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {showConcern ? (
        <Pressable
          onPress={() => router.push('/concern')}
          accessibilityRole="button"
          accessibilityLabel="Report a concern"
          hitSlop={6}
          style={{ width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="shield-outline" size={26} color={colors.attentionStrong} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => router.push('/account')}
        accessibilityRole="button"
        accessibilityLabel="Your account"
        hitSlop={6}
        style={{ width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="person-circle-outline" size={30} color={colors.teal} />
      </Pressable>
    </View>
  );
}

export function IssuesScreen({
  title,
  subtitle,
  emptyMessage,
  account,
  canReport,
}: {
  title: string;
  subtitle?: string;
  emptyMessage: string;
  account?: boolean;
  /** Shows a "Report a problem" button at the top. */
  canReport?: boolean;
}) {
  const q = useQuery(async () => {
    const rows = await loadIssues();
    // Reports waiting for approval first, then newest first.
    return [...rows].sort((a, b) => Number(b.status === 'awaiting_approval') - Number(a.status === 'awaiting_approval'));
  });
  const waiting = q.data?.filter((r) => r.status === 'awaiting_approval').length ?? 0;
  return (
    <Screen title={title} subtitle={subtitle} refreshing={q.loading} onRefresh={q.reload} headerRight={account ? <AccountButton /> : undefined}>
      {canReport ? <Button label="Report a problem" icon="construct" onPress={() => router.push('/report/new')} style={{ marginTop: 0, marginBottom: 12 }} /> : null}
      {canReport && waiting > 0 ? <Banner tone="attention" text={`${waiting} report${waiting === 1 ? '' : 's'} waiting for your approval.`} /> : null}
      <ListStates q={q} empty={{ title: 'Nothing here yet', message: emptyMessage, icon: 'construct-outline' }}>
        {(rows) => <IssueCards rows={rows} />}
      </ListStates>
    </Screen>
  );
}

/** Active managers' short names per property id. */
function managersByProperty(rows: OrgManager[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const r of rows) {
    if (r.status !== 'active') continue;
    for (const id of r.propertyIds) (out[id] ??= []).push(shortName(r.name));
  }
  return out;
}

export function PropertiesScreen({
  title,
  subtitle,
  emptyMessage,
  account,
  showManagers,
  children,
}: {
  title: string;
  subtitle?: string;
  emptyMessage: string;
  account?: boolean;
  /** Owners: show who manages each property. */
  showManagers?: boolean;
  children?: React.ReactNode;
}) {
  const q = useQuery(loadProperties);
  const m = useQuery(async () => (showManagers ? managersByProperty(await loadOrgManagers()) : undefined));
  // Owners: their plan and how much of it is used (Part 11). Hidden quietly if it can't load.
  const plan = useQuery(async () => (showManagers ? loadMyPlan() : undefined));
  return (
    <Screen
      title={title}
      subtitle={subtitle ?? (q.data ? `${q.data.length} ${q.data.length === 1 ? 'property' : 'properties'}` : undefined)}
      refreshing={q.loading}
      onRefresh={() => {
        q.reload();
        m.reload();
        plan.reload();
      }}
      headerRight={account ? <AccountButton /> : undefined}>
      {children}
      {plan.data ? <PlanSummary plan={plan.data} compact /> : null}
      <ListStates q={q} empty={{ title: 'No properties yet', message: emptyMessage, icon: 'home-outline' }}>
        {(rows) => <PropertyCards rows={rows} managers={m.data ?? undefined} />}
      </ListStates>
    </Screen>
  );
}

export function AccountScreen({ back }: { back?: boolean }) {
  return (
    <Screen title="Account" back={back}>
      <AccountPanel />
    </Screen>
  );
}
