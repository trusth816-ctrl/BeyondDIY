import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { ListStates } from '@/features/lists';
import { AccountButton } from '@/features/shared-screens';
import { endWorker, loadMyTeam, ROLE_LABELS, type TeamMember } from '@/features/verify/api';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { Alert } from '@/lib/alert';

function chip(m: TeamMember) {
  if (m.status === 'invited') return <Chip label="Invite sent" tone="attention" />;
  if (m.verified) return <Chip label="Verified" tone="verified" />;
  return <Chip label={`In review · ${m.stepsDone}/${m.stepsRequired}`} tone="attention" />;
}

/** The people who may attend jobs for this business. Only verified people can attend. */
export default function TradeTeam() {
  const q = useQuery(loadMyTeam);
  const [error, setError] = useState<string | null>(null);

  function remove(m: TeamMember) {
    Alert.alert(m.status === 'invited' ? 'Cancel this invite?' : `Remove ${m.name}?`, 'They will no longer be able to attend jobs for your business.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: m.status === 'invited' ? 'Cancel invite' : 'Remove',
        style: 'destructive',
        onPress: () =>
          void endWorker(m.linkId)
            .then(q.reload)
            .catch((e: unknown) => setError(friendlyError(e, 'That didn’t work. Please try again.'))),
      },
    ]);
  }

  return (
    <Screen title="Your team" subtitle="Only verified people can attend jobs" headerRight={<AccountButton />} refreshing={q.loading} onRefresh={q.reload}>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <AppText variant="bodyBold">You</AppText>
          <Chip label="Business owner" tone="navy" />
        </View>
      </Card>
      <ListStates q={q} empty={{ title: 'No workers yet', message: 'Invite people who work with you. Each creates their own account and is checked separately.', icon: 'people-outline' }}>
        {(rows) =>
          rows.map((m) => (
            <Card key={m.linkId} animate={false}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyBold">{m.name}</AppText>
                  <AppText variant="small">
                    {[m.role ? ROLE_LABELS[m.role] : null, m.doesGas ? (m.gasOk ? 'Gas Safe verified' : 'Gas work: needs Gas Safe') : null, m.status === 'invited' ? m.email : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </AppText>
                </View>
                {chip(m)}
              </View>
              <Button label={m.status === 'invited' ? 'Cancel invite' : 'Remove from team'} kind="secondary" onPress={() => remove(m)} />
            </Card>
          ))
        }
      </ListStates>
      <Button label="Invite a worker" icon="person-add" onPress={() => router.push('/workers/invite')} />
      <AppText variant="small">Workers create their own accounts. They can’t attend until every check is verified.</AppText>
    </Screen>
  );
}
