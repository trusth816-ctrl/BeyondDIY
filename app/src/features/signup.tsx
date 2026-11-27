import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, Checkbox, LinkText } from '@/components/ui';
import type { SignUpType } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { cleanEmail, PRIVACY_NOTICE_VERSION, TERMS_VERSION } from '@/lib/validation';

/** Invite code typed before sign-up, kept in secure storage until the tenant is signed in. */
export const PENDING_INVITE_KEY = 'pending_invite_code';

export type Consents = { adult: boolean; legal: boolean };

/** Age and legal consent, required for every account and checked again by the database. */
export function ConsentBlock({ value, onChange, showError }: { value: Consents; onChange: (v: Consents) => void; showError: boolean }) {
  const missing = showError && (!value.adult || !value.legal);
  return (
    <View style={{ marginTop: 6 }}>
      <Checkbox checked={value.adult} onChange={(adult) => onChange({ ...value, adult })} label="I am 18 or over" />
      <Checkbox
        checked={value.legal}
        onChange={(legal) => onChange({ ...value, legal })}
        label="I accept the privacy notice and terms of use"
      />
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <LinkText label="Read privacy notice" onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })} />
        <LinkText label="Read terms" onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })} />
      </View>
      {missing ? (
        <AppText variant="small" style={{ color: '#b91c1c' }} accessibilityRole="alert">
          Please tick both boxes to continue.
        </AppText>
      ) : null}
    </View>
  );
}

/** Creates the account. The database creates the profile and checks the account type and consent. */
export async function createAccount(input: {
  type: SignUpType;
  fullName: string;
  email: string;
  password: string;
  wantsHmoTools?: boolean;
}): Promise<{ ok: true; needsCode: boolean } | { ok: false; message: string }> {
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail(input.email),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName.trim(),
        account_type: input.type,
        wants_hmo_tools: input.type === 'owner' && input.wantsHmoTools ? 'true' : 'false',
        confirmed_adult: 'true',
        privacy_notice_version: PRIVACY_NOTICE_VERSION,
        terms_version: TERMS_VERSION,
      },
    },
  });
  if (error) return { ok: false, message: friendlyError(error) };
  // With email confirmation on, there is no session until the 6-digit code is entered.
  return { ok: true, needsCode: !data.session };
}
