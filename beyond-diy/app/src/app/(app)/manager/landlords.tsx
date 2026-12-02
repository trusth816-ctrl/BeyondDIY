import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Card, Chip } from '@/components/ui';
import { loadMyLandlords } from '@/features/data';
import { ListStates } from '@/features/lists';
import { PendingInvites } from '@/features/pending-invites';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@/hooks/use-query';

export default function ManagerLandlords() {
  const { profile } = useAuth();
  const q = useQuery(loadMyLandlords);
  return (
    <Screen title="Your landlords" subtitle={profile ? `Signed in as ${profile.full_name}` : undefined} refreshing={q.loading} onRefresh={q.reload}>
      <PendingInvites onChanged={q.reload} />
      <ListStates
        q={q}
        empty={{
          title: 'No landlords yet',
          message: 'When a landlord adds you by email, or approves your request to join, they appear here. Check your email is confirmed.',
          icon: 'business-outline',
        }}>
        {(rows) =>
          rows.map((l, idx) => (
            <Card key={l.id} delay={idx * 60}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <AppText variant="bodyBold" style={{ flex: 1 }}>
                  {l.name}
                </AppText>
                <Chip label="Manager" />
              </View>
              <AppText variant="small">
                {l.properties} {l.properties === 1 ? 'property' : 'properties'} assigned to you
              </AppText>
            </Card>
          ))
        }
      </ListStates>
    </Screen>
  );
}
