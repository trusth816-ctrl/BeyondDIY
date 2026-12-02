import { Redirect } from 'expo-router';

import { RoleTabs } from '@/components/role-tabs';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { loadTenantHome } from '@/features/data';
import { useQuery } from '@/hooks/use-query';

/** Tenants without a home yet are sent to enter their invite code. */
export default function TenantLayout() {
  const q = useQuery(loadTenantHome);

  if (q.loading && q.data === null && !q.error) {
    return (
      <Screen title="Your home">
        <LoadingState label="Finding your home" />
      </Screen>
    );
  }
  if (q.error) {
    return (
      <Screen title="Your home">
        <ErrorState message={q.error} onRetry={q.reload} />
      </Screen>
    );
  }
  if (!q.data) return <Redirect href="/join-home" />;

  return (
    <RoleTabs
      tabs={[
        { name: 'report', title: 'Report', icon: 'add-circle' },
        { name: 'issues', title: 'My issues', icon: 'list' },
      ]}
    />
  );
}
