import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { Screen } from '@/components/screen';
import { loadIssues, loadProperties } from '@/features/data';
import { IssueCards, ListStates, PropertyCards } from '@/features/lists';
import { AccountPanel } from '@/features/account-panel';
import { useQuery } from '@/hooks/use-query';
import { colors, MIN_TOUCH } from '@/theme/tokens';

export function AccountButton() {
  return (
    <Pressable
      onPress={() => router.push('/account')}
      accessibilityRole="button"
      accessibilityLabel="Your account"
      hitSlop={6}
      style={{ width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="person-circle-outline" size={30} color={colors.teal} />
    </Pressable>
  );
}

export function IssuesScreen({ title, subtitle, emptyMessage, account }: { title: string; subtitle?: string; emptyMessage: string; account?: boolean }) {
  const q = useQuery(loadIssues);
  return (
    <Screen title={title} subtitle={subtitle} refreshing={q.loading} onRefresh={q.reload} headerRight={account ? <AccountButton /> : undefined}>
      <ListStates q={q} empty={{ title: 'Nothing here yet', message: emptyMessage, icon: 'construct-outline' }}>
        {(rows) => <IssueCards rows={rows} />}
      </ListStates>
    </Screen>
  );
}

export function PropertiesScreen({ title, subtitle, emptyMessage, account, children }: { title: string; subtitle?: string; emptyMessage: string; account?: boolean; children?: React.ReactNode }) {
  const q = useQuery(loadProperties);
  return (
    <Screen
      title={title}
      subtitle={subtitle ?? (q.data ? `${q.data.length} ${q.data.length === 1 ? 'property' : 'properties'}` : undefined)}
      refreshing={q.loading}
      onRefresh={q.reload}
      headerRight={account ? <AccountButton /> : undefined}>
      {children}
      <ListStates q={q} empty={{ title: 'No properties yet', message: emptyMessage, icon: 'home-outline' }}>
        {(rows) => <PropertyCards rows={rows} />}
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
