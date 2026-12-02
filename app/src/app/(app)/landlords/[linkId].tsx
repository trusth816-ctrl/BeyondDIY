import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { leaveLandlord, loadManagerLandlords, loadPropertyOptions } from '@/features/managers/api';
import { useQuery } from '@/hooks/use-query';
import { Alert } from '@/lib/alert';
import { friendlyError } from '@/lib/errors';

/** For managers: one landlord, the properties they gave you, and leaving. */
export default function LandlordDetail() {
  const { linkId } = useLocalSearchParams<{ linkId: string }>();
  const q = useQuery(async () => {
    const l = (await loadManagerLandlords()).find((x) => x.linkId === linkId) ?? null;
    // The database only returns the properties assigned to you.
    const props = l && l.status === 'active' ? await loadPropertyOptions(l.organisationId) : [];
    return { l, props };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Landlord" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data?.l) {
    return (
      <Screen title="Landlord" back>
        <ErrorState message={q.error ?? 'You no longer work for this landlord.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const { l, props } = q.data;

  function confirmLeave() {
    const pending = l.status === 'requested';
    Alert.alert(
      pending ? 'Withdraw your request?' : `Stop managing for ${l.name}?`,
      pending ? 'The landlord won’t see it any more.' : 'You lose access to their properties straight away. They can add you again later.',
      [
        { text: 'Go back', style: 'cancel' },
        {
          text: pending ? 'Withdraw' : 'Stop managing',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            setError(null);
            leaveLandlord(l.linkId)
              .then(() => router.back())
              .catch((e: unknown) => setError(friendlyError(e, 'That didn’t work. Please try again.')))
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  }

  return (
    <Screen title={l.name} back refreshing={q.loading} onRefresh={q.reload}>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText style={{ flex: 1 }}>{l.status === 'active' ? 'You manage these properties for this landlord.' : 'Waiting for the landlord to approve your request.'}</AppText>
          <Chip label={l.status === 'active' ? 'Active' : 'Pending'} tone={l.status === 'active' ? 'verified' : 'attention'} />
        </View>
      </Card>

      {l.status === 'active' ? (
        <>
          <SectionTitle hint={`${props.length} assigned`}>Your properties</SectionTitle>
          {props.length === 0 ? (
            <Card animate={false}>
              <AppText>No properties assigned yet. Ask the landlord to choose some for you.</AppText>
            </Card>
          ) : (
            props.map((p) => (
              <Pressable key={p.id} onPress={() => router.push(`/property/${p.id}`)} accessibilityRole="button" accessibilityLabel={`${p.label}. Open property`}>
                <Card animate={false}>
                  <AppText variant="bodyBold">{p.label}</AppText>
                  <AppText variant="small">{p.detail}</AppText>
                </Card>
              </Pressable>
            ))
          )}
        </>
      ) : null}

      <Button label={l.status === 'requested' ? 'Withdraw request' : 'Stop managing for this landlord'} kind="danger" onPress={confirmLeave} loading={busy} />
    </Screen>
  );
}
