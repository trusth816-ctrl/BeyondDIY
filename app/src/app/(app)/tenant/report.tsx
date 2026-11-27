import { Linking, View } from 'react-native';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { formatDate, loadTenantHome } from '@/features/data';
import { AccountButton } from '@/features/shared-screens';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@/hooks/use-query';
import { colors } from '@/theme/tokens';

export default function TenantReport() {
  const { profile } = useAuth();
  const q = useQuery(loadTenantHome);
  const first = profile?.full_name.split(' ')[0] ?? '';

  return (
    <Screen title={`Hi ${first}`} subtitle="Your home" headerRight={<AccountButton />} refreshing={q.loading} onRefresh={q.reload}>
      {q.loading && !q.data ? <LoadingState /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data ? (
        <Card>
          <AppText variant="bodyBold">{q.data.address}</AppText>
          <AppText variant="small">
            {[q.data.roomName, q.data.town, `since ${formatDate(q.data.startDate)}`].filter(Boolean).join(' · ')}
          </AppText>
          <View style={{ flexDirection: 'row', marginTop: 6 }}>
            <Chip label="Tenant" />
          </View>
        </Card>
      ) : null}

      <Button label="Report a problem (coming in Part 5)" kind="locked" icon="construct" />

      {/* Emergency information is always visible. Red is used ONLY for emergencies. */}
      <Card tone="emergency" animate={false} style={{ marginTop: 16 }}>
        <AppText variant="bodyBold" style={{ color: colors.emergency }}>
          In an emergency
        </AppText>
        <AppText>Fire, smoke, or someone in danger: call 999.</AppText>
        <AppText>Smell gas: leave the building and call the Gas Emergency Line on 0800 002 001.</AppText>
        <Button label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
        <Button label="Call Gas Emergency 0800 002 001" kind="danger" icon="flame" onPress={() => void Linking.openURL('tel:0800002001')} />
      </Card>
    </Screen>
  );
}
