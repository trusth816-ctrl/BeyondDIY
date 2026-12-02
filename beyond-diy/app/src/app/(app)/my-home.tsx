import { router } from 'expo-router';
import { View } from 'react-native';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Card, Chip } from '@/components/ui';
import { formatDate, loadTenantHome } from '@/features/data';
import { loadMyPreferences } from '@/features/tenancy/api';
import { PreferencesForm } from '@/features/tenancy/preferences-form';
import { useQuery } from '@/hooks/use-query';

/** Tenant profile: what the landlord set (read-only) and what the tenant controls. */
export default function MyHome() {
  const q = useQuery(async () => {
    const home = await loadTenantHome();
    return home ? { home, prefs: await loadMyPreferences(home.tenancyId) } : null;
  });

  if (q.loading && !q.data) {
    return (
      <Screen title="My home" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="My home" back>
        <ErrorState message={q.error ?? 'You have not joined a home yet.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const { home, prefs } = q.data;

  return (
    <Screen title="My home" subtitle={home.address} back>
      <Card tone="tint" animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText variant="bodyBold" style={{ flex: 1 }}>
            {[home.roomName, `since ${formatDate(home.startDate)}`].filter(Boolean).join(' · ')}
          </AppText>
          <Chip label="Set by your landlord" />
        </View>
        <AppText variant="small">Ask your landlord if your room or dates need changing.</AppText>
      </Card>
      <PreferencesForm home={home} initial={prefs} submitLabel="Save" onSaved={() => router.back()} />
    </Screen>
  );
}
