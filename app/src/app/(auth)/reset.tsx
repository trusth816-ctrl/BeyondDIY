import { router } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { cleanEmail, emailError, otpError, passwordError } from '@/lib/validation';

/**
 * Password reset with an emailed code (no links), so it works in Expo Go.
 * Needs the Supabase "Reset password" email to include {{ .Token }} (README-PART-1, Step 4).
 */
export default function Reset() {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  async function sendCode() {
    setTouched(true);
    if (emailError(email)) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(cleanEmail(email));
    setBusy(false);
    // Same message whether or not the account exists, so emails can't be checked this way.
    if (err && /rate limit|too many/i.test(err.message)) {
      setError(friendlyError(err));
      return;
    }
    setTouched(false);
    setStep('code');
  }

  async function setNewPassword() {
    setTouched(true);
    if (otpError(code) || passwordError(password)) return;
    setBusy(true);
    setError(null);
    const { error: vErr } = await supabase.auth.verifyOtp({ email: cleanEmail(email), token: code.trim(), type: 'recovery' });
    if (vErr) {
      setBusy(false);
      setError(friendlyError(vErr));
      return;
    }
    const { error: uErr } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (uErr) {
      setError(friendlyError(uErr));
      return;
    }
    router.replace('/');
  }

  return (
    <Screen title="Reset password" back>
      {error ? <Banner text={error} /> : null}
      {step === 'email' ? (
        <>
          <AppText style={{ marginBottom: 8 }}>We’ll email you a code to set a new password.</AppText>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            error={touched ? emailError(email) : null}
          />
          <Button label="Send code" onPress={sendCode} loading={busy} />
        </>
      ) : (
        <>
          <Banner tone="tint" text={`If an account exists for ${cleanEmail(email)}, an email is on its way.`} />
          <AppText variant="small" style={{ marginBottom: 6 }}>
            If the email shows a link instead of a code, password reset in the app isn’t available yet. Contact us and we’ll help.
          </AppText>
          <TextField
            label="Code from the email"
            value={code}
            onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={8}
            error={touched ? otpError(code) : null}
          />
          <TextField
            label="New password"
            value={password}
            onChangeText={setPassword}
            secure
            autoComplete="new-password"
            hint="At least 12 characters, with letters and a number."
            error={touched ? passwordError(password) : null}
          />
          <Button label="Save new password" onPress={setNewPassword} loading={busy} />
        </>
      )}
    </Screen>
  );
}
