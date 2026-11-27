import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { loadWorkers } from '@/features/data';
import { ListStates } from '@/features/lists';
import { useQuery } from '@/hooks/use-query';

export default function TradeTeam() {
  const q = useQuery(loadWorkers);
  return (
    <Screen title="Your team" subtitle="Workers must pass verification before attending any job" refreshing={q.loading} onRefresh={q.reload}>
      <ListStates q={q} empty={{ title: 'No workers yet', message: 'Invite extra help by email. Each worker has their own account and is verified separately.', icon: 'people-outline' }}>
        {(rows) =>
          rows.map((w) => (
            <Card key={w.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyBold">{w.name ?? w.email}</AppText>
                  <AppText variant="small">{w.email}</AppText>
                </View>
                <Chip label={w.status === 'active' ? 'Worker' : 'Invited'} tone={w.status === 'active' ? 'teal' : 'attention'} />
              </View>
            </Card>
          ))
        }
      </ListStates>
      <Button label="Invite a worker (coming in Part 9)" kind="locked" icon="person-add" />
    </Screen>
  );
}
