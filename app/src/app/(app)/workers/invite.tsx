import { router } from 'expo-router';
import { useState } from 'react';

import { ChoiceChips, SwitchRow } from '@/components/form';
import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { inviteWorker, ROLE_LABELS, type WorkerRole } from '@/features/verify/api';
import { friendlyError } from '@/lib/errors';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Invite a worker by email. They create their own account and pass their own checks. */
export default function InviteWorker() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkerRole | null>(null);
  const [gas, setGas] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!name.trim()) return setError('Enter their full name.');
    if (!EMAIL.test(email.trim())) return setError('Enter a valid email address.');
    if (!role) return setError('Choose their role.');
    setBusy(true);
    setError(null);
    try {
      await inviteWorker(email, name, role, gas);
      setSent(true);
    } catch (e) {
      setError(friendlyError(e, 'The invite was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Screen title="Invite sent" back>
        <Banner tone="verified" text={`✓ ${name.trim()} is invited.`} />
        <Card animate={false}>
          <AppText variant="bodyBold">What they do next</AppText>
          <AppText>1. Download Beyond DIY and sign up as “Worker” with {email.trim().toLowerCase()}.</AppText>
          <AppText>2. Confirm their email, then accept your invite on their Jobs screen.</AppText>
          <AppText>3. Complete their checks on the Verify tab.</AppText>
        </Card>
        <Button label="Back to my team" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen title="Invite a worker" subtitle="They create their own account" back>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <TextField label="Full name" value={name} onChangeText={setName} maxLength={80} />
        <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
        <ChoiceChips label="Role" options={(Object.keys(ROLE_LABELS) as WorkerRole[]).map((r) => ({ value: r, label: ROLE_LABELS[r] }))} value={role} onChange={setRole} />
        <SwitchRow label="They do gas work" hint="They’ll need their own verified Gas Safe registration before attending gas jobs." value={gas} onChange={setGas} />
        <AppText variant="small">They must pass ID, right-to-work and criminal record checks before they can attend any job.</AppText>
        <Button label="Send invite" icon="send" onPress={() => void send()} loading={busy} />
      </Card>
    </Screen>
  );
}
