import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { ListStates } from '@/features/lists';
import { loadAdminOffers } from '@/features/plans/api';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';

export default function AdminOffers() {
  const q = useQuery(loadAdminOffers);
  return (
    <Screen title="Offers" subtitle="Launch offers and codes" refreshing={q.loading} onRefresh={q.reload} headerRight={<AccountButton />}>
      <ListStates q={q} empty={{ title: 'No offers yet', message: 'Add an offer to give new landlords free months on a plan.', icon: 'gift-outline' }}>
        {(rows) =>
          rows.map((o) => {
            const ended = o.endsAt != null && new Date(o.endsAt) < new Date();
            const full = o.places != null && o.used >= o.places;
            return (
              <Pressable
                key={o.id}
                onPress={() => router.push({ pathname: '/admin-edit/offer/[id]', params: { id: o.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${o.code}. Edit`}>
                <Card animate={false}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <AppText variant="bodyBold" style={{ flex: 1 }}>
                      {o.code}
                    </AppText>
                    <Chip label={!o.isActive ? 'Off' : ended ? 'Ended' : full ? 'Full' : 'Live'} tone={o.isActive && !ended && !full ? 'verified' : 'grey'} />
                  </View>
                  <AppText variant="small">{o.name}</AppText>
                  <AppText variant="small">
                    {o.freeMonths} free {o.freeMonths === 1 ? 'month' : 'months'} on {o.planCode} · {o.used}
                    {o.places != null ? ` of ${o.places}` : ''} used
                    {o.endsAt ? ` · ends ${new Date(o.endsAt).toLocaleDateString('en-GB')}` : ''}
                  </AppText>
                </Card>
              </Pressable>
            );
          })
        }
      </ListStates>
      <Button label="Add an offer" icon="add" kind="secondary" onPress={() => router.push({ pathname: '/admin-edit/offer/[id]', params: { id: 'new' } })} />
    </Screen>
  );
}
