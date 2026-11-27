import { useState } from 'react';
import { View } from 'react-native';

import { AppText, Banner, Button, Card } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useQuery } from '@/hooks/use-query';

type Invite = { kind: 'manager' | 'worker'; link_id: string; from_name: string; created_at: string };

async function loadInvites(): Promise<Invite[]> {
  const { data, error } = await supabase.rpc('my_pending_invites');
  if (error) throw error;
  return (data ?? []) as Invite[];
}

/**
 * Invites sent to this person's CONFIRMED email (managers from landlords, workers
 * from businesses). Accepting is checked again by the database.
 */
export function PendingInvites({ onChanged }: { onChanged?: () => void }) {
  const q = useQuery(loadInvites);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!q.data || q.data.length === 0) return null;

  async function respond(inv: Invite, accept: boolean) {
    setBusyId(inv.link_id + String(accept));
    setError(null);
    const fn = inv.kind === 'manager' ? 'respond_to_manager_invite' : 'respond_to_worker_invite';
    const { error: err } = await supabase.rpc(fn, { p_link_id: inv.link_id, p_accept: accept });
    setBusyId(null);
    if (err) {
      setError(friendlyError(err, 'We could not update this invite. Please try again.'));
      return;
    }
    q.reload();
    onChanged?.();
  }

  return (
    <View style={{ marginBottom: 8 }}>
      {error ? <Banner text={error} /> : null}
      {q.data.map((inv) => (
        <Card key={inv.link_id} tone="outline">
          <AppText variant="bodyBold">{inv.kind === 'manager' ? `${inv.from_name} wants you as their manager` : `${inv.from_name} invited you to their team`}</AppText>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Accept" onPress={() => void respond(inv, true)} loading={busyId === inv.link_id + 'true'} style={{ flex: 1 }} />
            <Button label="Decline" kind="secondary" onPress={() => void respond(inv, false)} loading={busyId === inv.link_id + 'false'} style={{ flex: 1 }} />
          </View>
        </Card>
      ))}
    </View>
  );
}
