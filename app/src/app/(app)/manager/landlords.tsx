import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { ListStates } from '@/features/lists';
import { loadManagerLandlords } from '@/features/managers/api';
import { PendingInvites } from '@/features/pending-invites';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';

export default function ManagerLandlords() {
  const { profile } = useAuth();
  const q = useQuery(loadManagerLandlords);
  return (
    <Screen title="Your landlords" subtitle={profile ? `Signed in as ${profile.full_name}` : undefined} refreshing={q.loading} onRefresh={q.reload}>
      <PendingInvites onChanged={q.reload} />
      <ListStates
        q={q}
        empty={{
          title: 'No landlords yet',
          message: 'When a landlord adds you by email, or approves your request, they appear here. Check your email is confirmed.',
          icon: 'business-outline',
        }}>
        {(rows) =>
          rows.map((l, idx) => (
            <Pressable
              key={l.linkId}
              onPress={() => router.push({ pathname: '/landlords/[linkId]', params: { linkId: l.linkId } })}
              accessibilityRole="button"
              accessibilityLabel={`${l.name}. Open`}
              style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
              <Card delay={Math.min(idx, 6) * 60}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <AppText variant="bodyBold" style={{ flex: 1 }}>
                    {l.name}
                  </AppText>
                  <Chip label={l.status === 'active' ? 'Active' : 'Pending'} tone={l.status === 'active' ? 'verified' : 'attention'} />
                </View>
                <AppText variant="small">
                  {l.status === 'active' ? `${l.properties} ${l.properties === 1 ? 'property' : 'properties'} assigned to you` : 'Waiting for the landlord to approve'}
                </AppText>
              </Card>
            </Pressable>
          ))
        }
      </ListStates>
      <Button label="Ask a landlord to add me" icon="person-add" kind="secondary" onPress={() => router.push('/landlords/request')} />
    </Screen>
  );
}
