import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { loadManagers } from '@/features/data';
import { ListStates } from '@/features/lists';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';

export default function OwnerTeam() {
  const q = useQuery(loadManagers);
  return (
    <Screen title="Team" subtitle="Owner and managers" refreshing={q.loading} onRefresh={q.reload} headerRight={<AccountButton />}>
      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <AppText variant="bodyBold">You</AppText>
            <AppText variant="small">All properties</AppText>
          </View>
          <Chip label="Owner" tone="navy" />
        </View>
      </Card>
      <ListStates q={q} empty={{ title: 'No managers yet', message: 'You can add a manager to look after some of your properties.', icon: 'people-outline' }}>
        {(rows) =>
          rows.map((m, idx) => (
            <Card key={m.id} delay={idx * 60}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyBold">{m.name}</AppText>
                  <AppText variant="small">
                    {m.status === 'active'
                      ? `${m.properties} ${m.properties === 1 ? 'property' : 'properties'}`
                      : m.status === 'requested'
                        ? 'Asked to join: waiting for you'
                        : 'Invite sent'}
                  </AppText>
                </View>
                <Chip label={m.status === 'active' ? 'Manager' : m.status === 'requested' ? 'Request' : 'Invited'} tone={m.status === 'active' ? 'teal' : 'attention'} />
              </View>
            </Card>
          ))
        }
      </ListStates>
      <Button label="Add manager (coming in Part 10)" kind="locked" icon="person-add" />
      <AppText variant="small" style={{ marginTop: 10 }}>
        Managers see only the properties you assign them. They cannot change billing or add other managers.
      </AppText>
    </Screen>
  );
}
