import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Card, Chip } from '@/components/ui';
import { formatDate, loadTenantHome } from '@/features/data';
import { loadMyPreferences } from '@/features/tenancy/api';
import { PreferencesForm } from '@/features/tenancy/preferences-form';
import { useQuery } from '@/hooks/use-query';

/** Tenant join, step 2: visit times, pets (if allowed) and consents. */
export default function AboutStay() {
  const q = useQuery(async () => {
    const home = await loadTenantHome();
    return home ? { home, prefs: await loadMyPreferences(home.tenancyId) } : null;
  });

  useEffect(() => {
    if (q.data === null && !q.loading && !q.error) router.replace('/join-home');
  }, [q.data, q.loading, q.error]);

  if (q.loading && !q.data) {
    return (
      <Screen title="About your stay" subtitle="Step 2 of 2">
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="About your stay" subtitle="Step 2 of 2">
        <ErrorState message={q.error ?? 'We could not find your home.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const { home, prefs } = q.data;

  return (
    <Screen title="About your stay" subtitle="Step 2 of 2">
      <Banner tone="verified" text={`✓ You’ve joined ${home.address}${home.town ? `, ${home.town}` : ''}`} />
      <Card tone="tint" animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText variant="bodyBold" style={{ flex: 1 }}>
            {[home.roomName, `starts ${formatDate(home.startDate)}`].filter(Boolean).join(' · ')}
          </AppText>
          <Chip label="Set by your landlord" />
        </View>
        <AppText variant="small">Your landlord manages these details.</AppText>
      </Card>
      <PreferencesForm home={home} initial={prefs} submitLabel="Join as tenant" onSaved={() => router.replace('/tenant/report')} />
    </Screen>
  );
}
