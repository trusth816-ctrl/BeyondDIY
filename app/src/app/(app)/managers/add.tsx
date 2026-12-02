import { router } from 'expo-router';
import { useState } from 'react';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { inviteManager, loadPropertyOptions, validEmail } from '@/features/managers/api';
import { PropertyPicker } from '@/features/managers/property-picker';
import { loadMyOrg } from '@/features/property/api';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';

/** Lead owner invites a manager by email and chooses their properties. */
export default function AddManager() {
  const q = useQuery(async () => {
    const org = await loadMyOrg();
    if (!org) throw new Error('Not allowed');
    return { org, options: await loadPropertyOptions(org.id) };
  });
  const [email, setEmail] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function send() {
    if (!q.data) return;
    if (!validEmail(email)) return setError('Enter a valid email address.');
    if (selected.length === 0) return setError('Choose at least one property for them to look after.');
    setBusy(true);
    setError(null);
    try {
      await inviteManager(q.data.org.id, email, selected);
      setSent(email.trim().toLowerCase());
    } catch (e) {
      setError(friendlyError(e, 'The invite was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Screen title="Invite sent" back>
        <Banner tone="verified" text={`✓ ${sent} is invited as your manager.`} />
        <Card animate={false}>
          <AppText variant="bodyBold">What they do next</AppText>
          <AppText>1. Sign up for Beyond DIY as “Manager” with {sent}.</AppText>
          <AppText>2. Confirm their email.</AppText>
          <AppText>3. Accept your invite on their Landlords screen. They then see the {selected.length === 1 ? 'property' : `${selected.length} properties`} you chose.</AppText>
        </Card>
        <Button label="Back to my team" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (q.loading && !q.data) {
    return (
      <Screen title="Add a manager" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Add a manager" back>
        <ErrorState message={q.error ?? 'This isn’t available.'} onRetry={q.reload} />
      </Screen>
    );
  }
  if (!q.data.org.isLead) {
    return (
      <Screen title="Add a manager" back>
        <Banner tone="attention" text="Only the lead owner can add managers." />
      </Screen>
    );
  }

  return (
    <Screen title="Add a manager" subtitle="They only see the properties you choose" back>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <TextField label="Their email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
        <AppText variant="small">They must sign up with this exact email to accept.</AppText>
      </Card>
      <SectionTitle hint={`${selected.length} chosen`}>Properties they look after</SectionTitle>
      <Card animate={false}>
        <PropertyPicker options={q.data.options} selected={selected} onChange={setSelected} />
      </Card>
      <Button label="Send invite" icon="send" onPress={() => void send()} loading={busy} />
      <AppText variant="small">You can change their properties or remove them at any time on the Team tab.</AppText>
    </Screen>
  );
}
