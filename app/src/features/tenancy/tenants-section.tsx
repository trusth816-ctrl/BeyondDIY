import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip } from '@/components/ui';
import { useQuery } from '@/hooks/use-query';
import { isoToUk } from '@/lib/dates';

import { loadTenancies, petsConflicts, type TenancyRow } from './api';

export function inviteChip(t: TenancyRow) {
  switch (t.invite.kind) {
    case 'joined':
      return <Chip label="Tenant" />;
    case 'active':
      return <Chip label="Invite sent" tone="attention" />;
    case 'expired':
      return <Chip label="Code expired" tone="attention" />;
    default:
      return <Chip label="No code yet" tone="attention" />;
  }
}

/** Tenants and pending invites on the property page. */
export function TenantsSection({ propertyId }: { propertyId: string }) {
  const q = useQuery(async () => {
    const [rows, conflicts] = await Promise.all([loadTenancies(propertyId), petsConflicts(propertyId)]);
    return { rows, conflicts };
  });

  return (
    <>
      <SectionTitle hint={q.data ? `${q.data.rows.filter((r) => r.status === 'active').length} joined · ${q.data.rows.filter((r) => r.status === 'awaiting_tenant').length} invited` : undefined}>
        Tenants
      </SectionTitle>
      {q.loading && !q.data ? <LoadingState label="Loading tenants" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && q.data.conflicts.length > 0 ? (
        <Banner tone="attention" text={`${q.data.conflicts.length} tenant${q.data.conflicts.length === 1 ? ' has' : 's have'} a pet recorded, but pets are no longer allowed here.`} />
      ) : null}
      {q.data?.rows.length === 0 ? <AppText variant="small">No tenants yet. Invite your first tenant with a one-time code.</AppText> : null}
      {q.data?.rows.map((t) => (
        <Pressable
          key={t.id}
          onPress={() => router.push({ pathname: '/property/tenancy', params: { id: t.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${t.tenantName ?? 'Waiting for tenant'}${t.roomName ? `, ${t.roomName}` : ''}. Open`}>
          <Card animate={false}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyBold">{t.tenantName ?? 'Waiting for tenant to join'}</AppText>
                <AppText variant="small">
                  {[t.roomName ?? 'Whole property', `from ${isoToUk(t.startDate)}`, t.hasPets ? `pet: ${t.petDetails ?? 'yes'}` : null].filter(Boolean).join(' · ')}
                </AppText>
              </View>
              {inviteChip(t)}
            </View>
          </Card>
        </Pressable>
      ))}
      <Button label="Invite a tenant" icon="person-add" onPress={() => router.push({ pathname: '/property/invite', params: { propertyId } })} />
    </>
  );
}
