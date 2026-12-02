import { router } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@/components/screen';
import { Banner, Button, LinkText, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { cleanEmail, emailError } from '@/lib/validation';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const eErr = touched ? emailError(email) : null;
  const pErr = touched && !password ? 'Enter your password.' : null;

  async function submit() {
    setTouched(true);
    if (emailError(email) || !password) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: cleanEmail(email), password });
    setBusy(false);
    if (err) {
      if (/email not confirmed/i.test(err.message)) {
        await supabase.auth.resend({ type: 'signup', email: cleanEmail(email) });
        router.push({ pathname: '/verify', params: { email: cleanEmail(email) } });
        return;
      }
      setError(friendlyError(err));
      return;
    }
    // The root layout sees the new session and moves to the right home screen.
    router.replace('/');
  }

  return (
    <Screen title="Sign in" back>
      {error ? <Banner text={error} /> : null}
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        error={eErr}
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="current-password"
        textContentType="password"
        error={pErr}
        onSubmitEditing={submit}
      />
      <Button label="Sign in" onPress={submit} loading={busy} />
      <LinkText label="Forgot your password?" onPress={() => router.push('/reset')} />
    </Screen>
  );
}
