import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { loadOrgManagers, type OrgManager } from '@/features/managers/api';
import { ListStates } from '@/features/lists';
import { loadMyOrg } from '@/features/property/api';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';

function summary(m: OrgManager): string {
  const props = `${m.propertyIds.length} ${m.propertyIds.length === 1 ? 'property' : 'properties'}`;
  if (m.status === 'invited') return `Invite sent${m.email && m.email !== m.name ? ` to ${m.email}` : ''} · ${props} when they accept`;
  if (m.status === 'requested') return `${m.email ?? ''} asked to manage for you`.trim();
  return `${props} · ${m.tenants} ${m.tenants === 1 ? 'tenant' : 'tenants'}`;
}

function ManagerCard({ m, idx }: { m: OrgManager; idx: number }) {
  const open = () => router.push({ pathname: '/managers/[linkId]', params: { linkId: m.linkId } });
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${m.name}. Open`} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card delay={Math.min(idx, 6) * 60}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyBold">{m.name}</AppText>
            <AppText variant="small">{summary(m)}</AppText>
          </View>
          <Chip label={m.status === 'active' ? 'Manager' : m.status === 'requested' ? 'Request' : 'Invited'} tone={m.status === 'active' ? 'teal' : 'attention'} />
        </View>
        {m.status === 'requested' ? <Button label="Review request" onPress={open} /> : null}
      </Card>
    </Pressable>
  );
}

export default function OwnerTeam() {
  const q = useQuery(async () => {
    const [org, managers] = await Promise.all([loadMyOrg(), loadOrgManagers()]);
    return { isLead: org?.isLead ?? false, managers };
  });
  const requests = q.data?.managers.filter((m) => m.status === 'requested') ?? [];

  return (
    <Screen title="Team" subtitle="Owner and managers" refreshing={q.loading} onRefresh={q.reload} headerRight={<AccountButton />}>
      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <AppText variant="bodyBold">You</AppText>
            <AppText variant="small">All properties</AppText>
          </View>
          <Chip label={q.data?.isLead === false ? 'Co-owner' : 'Owner'} tone="navy" />
        </View>
      </Card>

      {requests.length > 0 ? (
        <>
          <SectionTitle hint="Choose their properties, then approve">Manager requests</SectionTitle>
          {requests.map((m, idx) => (
            <ManagerCard key={m.linkId} m={m} idx={idx} />
          ))}
          <SectionTitle>Managers</SectionTitle>
        </>
      ) : null}

      <ListStates
        q={{ ...q, data: q.data ? q.data.managers.filter((m) => m.status !== 'requested') : null }}
        empty={{ title: 'No managers yet', message: 'Add a manager to look after some of your properties. They only see the properties you choose.', icon: 'people-outline' }}>
        {(rows) => rows.map((m, idx) => <ManagerCard key={m.linkId} m={m} idx={idx} />)}
      </ListStates>

      {q.data?.isLead ? (
        <Button label="Add a manager" icon="person-add" onPress={() => router.push('/managers/add')} />
      ) : q.data ? (
        <AppText variant="small" style={{ marginTop: 10 }}>
          Only the lead owner can add or remove managers. You can change which properties a manager looks after.
        </AppText>
      ) : null}
      <AppText variant="small" style={{ marginTop: 10 }}>
        Managers see only the properties you choose. They can report and follow problems, but can’t approve prices, change billing or add other managers.
      </AppText>
    </Screen>
  );
}
