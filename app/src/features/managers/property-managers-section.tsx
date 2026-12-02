import { router } from 'expo-router';
import { View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { useQuery } from '@/hooks/use-query';
import { loadPropertyManagers } from './api';

/** Who manages this property. Owners can change it from here. */
export function PropertyManagersSection({ propertyId, isOwner }: { propertyId: string; isOwner: boolean }) {
  const q = useQuery(() => loadPropertyManagers(propertyId));
  if (!q.data) return null; // quietly hidden while loading or if not allowed

  return (
    <>
      <SectionTitle>Manager</SectionTitle>
      <Card animate={false}>
        {q.data.length === 0 ? (
          <AppText>{isOwner ? 'No manager. You look after this property yourself.' : 'No manager assigned.'}</AppText>
        ) : (
          q.data.map((m) => (
            <View key={m.linkId} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 2 }}>
              <AppText variant="bodyBold" style={{ flex: 1 }}>
                {m.name}
              </AppText>
              <Chip label="Manager" />
            </View>
          ))
        )}
        {isOwner ? (
          q.data.length === 1 ? (
            <Button label="Change" kind="secondary" onPress={() => router.push({ pathname: '/managers/[linkId]', params: { linkId: q.data![0].linkId } })} />
          ) : (
            <Button label="Manage on the Team tab" kind="secondary" onPress={() => router.push('/owner/team')} />
          )
        ) : null}
      </Card>
    </>
  );
}
