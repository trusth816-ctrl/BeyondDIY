import { router } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, LinkText, TextField } from '@/components/ui';
import { ConsentBlock, createAccount, PENDING_INVITE_KEY, type Consents } from '@/features/signup';
import { secureValue } from '@/lib/supabase';
import { cleanEmail, emailError, nameError, normaliseInviteCode, passwordError } from '@/lib/validation';
import { colors } from '@/theme/tokens';

/**
 * Tenant join, step 1. The code is checked by the database straight after the
 * email is confirmed (codes can only be used by signed-in tenant accounts, which
 * lets us limit guessing to 5 tries per account).
 */
export default function Join() {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consents, setConsents] = useState<Consents>({ adult: false, legal: false });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeErr = touched && !normaliseInviteCode(code) ? 'Enter the 8-character code from your landlord.' : null;

  async function submit() {
    setTouched(true);
    const clean = normaliseInviteCode(code);
    if (!clean || nameError(name) || emailError(email) || passwordError(password) || !consents.adult || !consents.legal) return;
    setBusy(true);
    setError(null);
    await secureValue.set(PENDING_INVITE_KEY, clean);
    const res = await createAccount({ type: 'tenant', fullName: name, email, password });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    if (res.needsCode) router.replace({ pathname: '/verify', params: { email: cleanEmail(email) } });
    else router.replace('/');
  }

  return (
    <Screen title="Join your home" subtitle="Step 1 of 2" back>
      {error ? <Banner text={error} /> : null}
      <TextField
        label="Invite code"
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="K7M2-QX9P"
        maxLength={11}
        error={codeErr}
        hint="Your landlord gives you this. It works once and lasts 7 days."
      />
      <TextField label="Full name" value={name} onChangeText={setName} autoComplete="name" error={touched ? nameError(name) : null} />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={touched ? emailError(email) : null}
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        hint="At least 12 characters, with letters and a number."
        error={touched ? passwordError(password) : null}
      />
      <ConsentBlock value={consents} onChange={setConsents} showError={touched} />
      <Button label="Next" onPress={submit} loading={busy} />
      <Card tone="tint" animate={false} style={{ marginTop: 12 }}>
        <AppText variant="small" style={{ color: colors.teal }}>
          No ID or immigration documents are needed.
        </AppText>
      </Card>
      <LinkText label="I already have an account" onPress={() => router.replace('/sign-in')} />
    </Screen>
  );
}
