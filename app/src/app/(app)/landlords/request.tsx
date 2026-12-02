import { router } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { requestLandlord, validEmail } from '@/features/managers/api';
import { friendlyError } from '@/lib/errors';

/** A manager asks a landlord to add them, using the landlord's email. */
export default function RequestLandlord() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!validEmail(email)) return setError('Enter the landlord’s email address.');
    setBusy(true);
    setError(null);
    try {
      await requestLandlord(email);
      setSent(true);
    } catch (e) {
      setError(friendlyError(e, 'The request was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Screen title="Request sent" back>
        {/* The same message whether or not the landlord exists, so emails can't be checked this way. */}
        <Banner tone="verified" text="✓ If that email belongs to a landlord on Beyond DIY, they’ll see your request." />
        <Card animate={false}>
          <AppText>When they approve and choose your properties, they appear on your Landlords screen as Active.</AppText>
        </Card>
        <Button label="Back to my landlords" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen title="Ask a landlord to add me" subtitle="They choose which properties you look after" back>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <TextField label="Landlord’s email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="off" maxLength={254} />
        <AppText variant="small">Use the email the landlord signs in to Beyond DIY with.</AppText>
        <Button label="Send request" icon="send" onPress={() => void send()} loading={busy} />
      </Card>
    </Screen>
  );
}
