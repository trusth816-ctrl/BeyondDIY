import { router } from 'expo-router';

import { Button } from '@/components/ui';
import { loadProperties } from '@/features/data';
import { PropertiesScreen } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';

export default function HomeownerHome() {
  const { profile } = useAuth();
  const first = profile?.full_name.split(' ')[0] ?? '';
  const q = useQuery(loadProperties);
  const hasHome = (q.data?.length ?? 0) > 0;
  return (
    <PropertiesScreen title={`Hi ${first}`} subtitle="Your home" emptyMessage="Tell us about your home to get help from verified tradespeople.">
      {!q.loading && !hasHome ? (
        <Button label="Tell us about your home" icon="home" onPress={() => router.push('/property/new')} style={{ marginTop: 0, marginBottom: 12 }} />
      ) : null}
      {hasHome ? (
        <Button label="Report a problem" icon="construct" onPress={() => router.push('/report/new')} style={{ marginTop: 0, marginBottom: 12 }} />
      ) : null}
    </PropertiesScreen>
  );
}
