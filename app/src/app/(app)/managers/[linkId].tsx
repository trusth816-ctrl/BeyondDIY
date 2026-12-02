import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { approveRequest, declineRequest, loadOrgManagers, loadPropertyOptions, removeManager, setManagerProperties } from '@/features/managers/api';
import { PropertyPicker } from '@/features/managers/property-picker';
import { loadMyOrg } from '@/features/property/api';
import { useQuery } from '@/hooks/use-query';
import { Alert } from '@/lib/alert';
import { friendlyError } from '@/lib/errors';

/** One manager, invite or request: choose their properties, approve, cancel or remove. */
export default function ManagerDetail() {
  const { linkId } = useLocalSearchParams<{ linkId: string }>();
  const q = useQuery(async () => {
    const [org, managers] = await Promise.all([loadMyOrg(), loadOrgManagers()]);
    const m = managers.find((x) => x.linkId === linkId) ?? null;
    const options = m ? await loadPropertyOptions(m.organisationId) : [];
    return { isLead: org?.isLead ?? false, m, options };
  });
  const [selected, setSelected] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (q.loading && !q.data) {
    return (
      <Screen title="Manager" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data?.m) {
    return (
      <Screen title="Manager" back>
        <ErrorState message={q.error ?? 'This manager is no longer on your team.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const { m, isLead, options } = q.data;
  // Until the owner ticks something, show the manager's current properties.
  const ids = selected ?? m.propertyIds;
  const changed = ids.length !== m.propertyIds.length || ids.some((id) => !m.propertyIds.includes(id));

  async function run(key: string, fn: () => Promise<void>, after: 'back' | 'stay') {
    setBusy(key);
    setError(null);
    setSaved(false);
    try {
      await fn();
      if (after === 'back') router.back();
      else {
        setSaved(true);
        q.reload();
      }
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  function confirmRemove() {
    const invite = m.status === 'invited';
    Alert.alert(
      invite ? 'Cancel this invite?' : `Remove ${m.name}?`,
      invite ? 'The invite stops working straight away.' : 'They lose access to all your properties straight away. Past reports stay in your records.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: invite ? 'Cancel invite' : 'Remove', style: 'destructive', onPress: () => void run('remove', () => removeManager(m.linkId), 'back') },
      ],
    );
  }

  function confirmDecline() {
    Alert.alert(`Decline ${m.name}?`, 'They won’t get access. They can ask again later.', [
      { text: 'Go back', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => void run('decline', () => declineRequest(m.linkId), 'back') },
    ]);
  }

  return (
    <Screen title={m.name} subtitle={m.email ?? undefined} back>
      {error ? <Banner text={error} /> : null}
      {saved ? <Banner tone="verified" text="✓ Saved." /> : null}

      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText style={{ flex: 1 }}>
            {m.status === 'active'
              ? `Manages ${m.propertyIds.length} ${m.propertyIds.length === 1 ? 'property' : 'properties'} · ${m.tenants} ${m.tenants === 1 ? 'tenant' : 'tenants'}`
              : m.status === 'invited'
                ? 'Invite sent. They get these properties when they accept.'
                : 'Asked to manage for you. Choose their properties, then approve.'}
          </AppText>
          <Chip label={m.status === 'active' ? 'Manager' : m.status === 'requested' ? 'Request' : 'Invited'} tone={m.status === 'active' ? 'teal' : 'attention'} />
        </View>
      </Card>

      <SectionTitle hint={`${ids.length} chosen`}>Properties they look after</SectionTitle>
      <Card animate={false}>
        <PropertyPicker options={options} selected={ids} onChange={setSelected} />
      </Card>

      {m.status === 'requested' ? (
        isLead ? (
          <>
            <Button
              label="Approve"
              icon="checkmark"
              disabled={ids.length === 0}
              onPress={() => void run('approve', () => approveRequest(m.linkId, ids), 'back')}
              loading={busy === 'approve'}
            />
            <Button label="Decline" kind="secondary" onPress={confirmDecline} loading={busy === 'decline'} />
            {ids.length === 0 ? <AppText variant="small">Choose at least one property to approve.</AppText> : null}
          </>
        ) : (
          <AppText variant="small">Only the lead owner can approve or decline requests.</AppText>
        )
      ) : (
        <>
          <Button label="Save properties" icon="save-outline" disabled={!changed} onPress={() => void run('save', () => setManagerProperties(m.linkId, ids), 'stay')} loading={busy === 'save'} />
          {isLead ? (
            <Button label={m.status === 'invited' ? 'Cancel invite' : 'Remove manager'} kind="danger" onPress={confirmRemove} loading={busy === 'remove'} />
          ) : (
            <AppText variant="small">Only the lead owner can remove a manager.</AppText>
          )}
        </>
      )}
      <AppText variant="small" style={{ marginTop: 10 }}>
        Managers can report and follow problems on their properties. They can’t approve prices or see your other properties.
      </AppText>
    </Screen>
  );
}
