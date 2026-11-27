import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErrorState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, TextField, Toggle } from '@/components/ui';
import { isSignUpRole, ROLE_OPTIONS } from '@/features/roles';
import { ConsentBlock, createAccount, type Consents } from '@/features/signup';
import { cleanEmail, emailError, nameError, passwordError } from '@/lib/validation';
import { colors } from '@/theme/tokens';

export default function Details() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hmo, setHmo] = useState(false);
  const [consents, setConsents] = useState<Consents>({ adult: false, legal: false });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isSignUpRole(role)) {
    return (
      <Screen title="Your details" back>
        <ErrorState message="Please go back and choose who you are." onRetry={() => router.replace('/choose-role')} />
      </Screen>
    );
  }
  const roleLabel = ROLE_OPTIONS.find((r) => r.type === role)?.title ?? '';

  async function submit() {
    setTouched(true);
    if (!isSignUpRole(role) || nameError(name) || emailError(email) || passwordError(password) || !consents.adult || !consents.legal) return;
    setBusy(true);
    setError(null);
    const res = await createAccount({ type: role, fullName: name, email, password, wantsHmoTools: hmo });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    if (res.needsCode) router.replace({ pathname: '/verify', params: { email: cleanEmail(email) } });
    else router.replace('/');
  }

  return (
    <Screen title="Your details" subtitle={roleLabel} back>
      {error ? <Banner text={error} /> : null}
      <TextField label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" error={touched ? nameError(name) : null} />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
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

      {role === 'owner' ? (
        <>
          <Card tone="outline" animate={false}>
            <AppText variant="bodyBold">Do you let rooms to separate people?</AppText>
            <AppText variant="small" style={{ marginVertical: 4 }}>
              HMO tools are available to you. They’re optional, and you can turn them on later.
            </AppText>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Chip label="Optional" />
              <Toggle value={hmo} onChange={setHmo} label="Turn on HMO tools" />
            </View>
          </Card>
          <AppText variant="small" style={{ marginBottom: 6 }}>
            A council licence may still be needed for some shared houses. We’ll help you check.
          </AppText>
        </>
      ) : null}

      {role === 'worker' ? (
        <Card tone="tint" animate={false}>
          <AppText variant="small" style={{ color: colors.teal }}>
            Use the same email your employer invited. You’ll see their invite after confirming your email. You must pass
            verification before attending any job.
          </AppText>
        </Card>
      ) : null}

      <ConsentBlock value={consents} onChange={setConsents} showError={touched} />
      <Button label="Create account" onPress={submit} loading={busy} />
    </Screen>
  );
}
