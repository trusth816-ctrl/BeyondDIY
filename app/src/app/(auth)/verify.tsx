import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, LinkText, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { emailError, otpError } from '@/lib/validation';
import { colors } from '@/theme/tokens';

/**
 * Email confirmation. With your own email provider, the email shows a code (best in Expo Go).
 * On Supabase's default sender (templates locked since June 2026) it shows a LINK:
 * the person taps it, then signs in normally.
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
    <Screen title="Check your email" subtitle={validEmail ? `If ${email} is new, we’ve sent it a code` : undefined} back>
      {error ? <Banner text={error} /> : null}
      {info ? <Banner tone="tint" text={info} /> : null}
      <AppText style={{ marginBottom: 8 }}>
        Enter the code from the email below. Already have an account with this email? We don’t send a new code: sign in instead.
      </AppText>
      <LinkText label="I already have an account: sign in" onPress={() => router.replace('/sign-in')} />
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
      <Card tone="tint" animate={false} style={{ marginTop: 12 }}>
        <AppText variant="small" style={{ color: colors.teal }}>
          Got a link instead of a code? Tap the link in the email to confirm, then come back and sign in.
        </AppText>
        <AppText variant="small" style={{ marginTop: 6 }}>
          No email after a few minutes? Check spam. If you already have an account with this email, we don’t send a new code: sign in, or reset your password.
        </AppText>
        <Button label="I’ve confirmed by link: sign in" kind="secondary" onPress={() => router.replace('/sign-in')} />
      </Card>
      <LinkText
        label={cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
        onPress={() => void resend()}
        hint={cooldown > 0 ? 'Please wait before asking for another code' : undefined}
      />
    </Screen>
  );
}
