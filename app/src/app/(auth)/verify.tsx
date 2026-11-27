import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, LinkText, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { emailError, otpError } from '@/lib/validation';

/**
 * Email confirmation with a code (no links), so it works inside Expo Go.
 * Needs the Supabase "Confirm signup" email to include {{ .Token }} (README-PART-1, Step 4).
 */
export default function Verify() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const validEmail = typeof email === 'string' && !emailError(email);

  async function submit() {
    if (!validEmail || otpError(code)) {
      setError('Enter the code from the email.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ email: email as string, token: code.trim(), type: 'email' });
    setBusy(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    router.replace('/');
  }

  async function resend() {
    if (!validEmail || cooldown > 0) return;
    setError(null);
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: email as string });
    if (err) setError(friendlyError(err));
    else {
      setInfo('A new code is on its way. Check your spam folder too.');
      setCooldown(60);
    }
  }

  return (
    <Screen title="Check your email" subtitle={validEmail ? `We sent a code to ${email}` : undefined} back>
      {error ? <Banner text={error} /> : null}
      {info ? <Banner tone="tint" text={info} /> : null}
      <AppText style={{ marginBottom: 8 }}>Enter the code from the email to confirm it’s you.</AppText>
      <TextField
        label="Confirmation code"
        value={code}
        onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={8}
        onSubmitEditing={submit}
      />
      <Button label="Confirm" onPress={submit} loading={busy} />
      <LinkText
        label={cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
        onPress={() => void resend()}
        hint={cooldown > 0 ? 'Please wait before asking for another code' : undefined}
      />
    </Screen>
  );
}
