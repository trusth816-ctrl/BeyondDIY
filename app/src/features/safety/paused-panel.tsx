import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';
import { loadMySuspension, requestReview } from './api';

/** A thin bar at the top of every tab when the account is paused. Tapping opens Account. */
export function PausedBar() {
  const q = useQuery(loadMySuspension);
  if (!q.data) return null;
  return (
    <Pressable
      onPress={() => router.push('/account')}
      accessibilityRole="button"
      accessibilityLabel="Your account is paused. Open Account for details"
      style={{ backgroundColor: colors.attentionTint, paddingVertical: 8, paddingHorizontal: 16 }}>
      <AppText variant="small" style={{ textAlign: 'center' }}>
        {q.data.kind === 'pause' ? 'Your account is paused' : 'Your account is suspended'} · Tap for details
      </AppText>
    </Pressable>
  );
}

/** On the Account screen: why the account is paused, and asking us to look again. */
export function PausedPanel() {
  const q = useQuery(loadMySuspension);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!q.data) return null;
  const s = q.data;

  async function send() {
    if (message.trim().length < 10) return setError('Tell us why we should look again (at least 10 characters).');
    setBusy(true);
    setError(null);
    try {
      await requestReview(message);
      setMessage('');
      q.reload();
    } catch (e) {
      setError(friendlyError(e, 'That wasn’t sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card tone="attention" animate={false}>
      <AppText variant="bodyBold">{s.kind === 'pause' ? 'Account paused' : 'Account suspended'}</AppText>
      <AppText>{s.message}</AppText>
      {s.endsAt ? <AppText variant="small">Until {new Date(s.endsAt).toLocaleDateString('en-GB')}</AppText> : null}
      <AppText variant="small">While it’s paused you can’t take jobs, report problems, quote, pay or leave reviews. You can still see your history.</AppText>
      {error ? <Banner text={error} /> : null}
      {s.reviewRequested ? (
        <AppText variant="small" style={{ marginTop: 6 }}>
          ✓ You’ve asked us to look again. We’ll be in touch.
        </AppText>
      ) : (
        <>
          <TextField label="Ask us to look again" value={message} onChangeText={setMessage} multiline maxLength={2000} hint="Tell us anything we should know." />
          <Button label="Send" kind="secondary" onPress={() => void send()} loading={busy} />
        </>
      )}
    </Card>
  );
}
