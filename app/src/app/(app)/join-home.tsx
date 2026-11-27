import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { PENDING_INVITE_KEY } from '@/features/signup';
import { AccountPanel } from '@/features/account-panel';
import { friendlyError } from '@/lib/errors';
import { secureValue, supabase } from '@/lib/supabase';
import { formatInviteCode, normaliseInviteCode } from '@/lib/validation';

type RedeemResult = { ok: boolean; tenancy_id: string | null; message: string };

/** Signed-in tenant without a home: enter (or auto-use) the invite code. */
export default function JoinHome() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  async function redeem(raw: string) {
    const clean = normaliseInviteCode(raw);
    if (!clean) {
      setError('Enter the 8-character code from your landlord.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('redeem_tenant_invite', { p_code: clean });
    setBusy(false);
    await secureValue.remove(PENDING_INVITE_KEY);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    const res = (Array.isArray(data) ? data[0] : data) as RedeemResult | undefined;
    if (!res?.ok) {
      setError(res?.message ?? 'That code is not valid or has expired.');
      return;
    }
    router.replace('/about-stay');
  }

  // Use the code typed before sign-up, once.
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    secureValue.get(PENDING_INVITE_KEY).then((saved) => {
      if (saved) {
        setCode(formatInviteCode(saved));
        void redeem(saved);
      }
    });
  }, []);

  return (
    <Screen title="Join your home" subtitle="Enter the code from your landlord">
      {error ? <Banner text={error} /> : null}
      <TextField
        label="Invite code"
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="K7M2-QX9P"
        maxLength={11}
        hint="It works once and lasts 7 days. After 5 wrong tries, wait 15 minutes."
      />
      <Button label="Join home" onPress={() => void redeem(code)} loading={busy} />
      <Card tone="tint" animate={false} style={{ marginTop: 16 }}>
        <AppText variant="small">Don’t have a code? Ask your landlord to create one for your room in the Beyond DIY app.</AppText>
      </Card>
      <AccountPanel />
    </Screen>
  );
}
