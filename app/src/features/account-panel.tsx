import { router } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { AppText, Button, Card, Chip, LinkText } from '@/components/ui';
import { ROLE_LABEL } from '@/features/roles';
import { PausedPanel } from '@/features/safety/paused-panel';
import { useAuth } from '@/lib/auth';
import { Alert } from '@/lib/alert';

/** Account details, legal links, account deletion request and sign out. Shared by every role. */
export function AccountPanel() {
  const { profile, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!profile) return null;

  function confirmSignOut() {
    Alert.alert('Sign out?', 'You can sign back in at any time.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          await signOut();
          setBusy(false);
        },
      },
    ]);
  }

  return (
    <>
      <PausedPanel />
      <Card animate={false}>
        <AppText variant="bodyBold">{profile.full_name}</AppText>
        <AppText variant="small" selectable>
          {profile.email}
        </AppText>
        <Chip label={ROLE_LABEL[profile.account_type]} tone={profile.account_type === 'owner' ? 'navy' : 'teal'} />
        {profile.account_type === 'owner' ? (
          <AppText variant="small">HMO tools: {profile.wants_hmo_tools ? 'on' : 'off (optional)'}</AppText>
        ) : null}
      </Card>
      {profile.account_type !== 'admin' ? (
        <Button label="Report a concern" kind="secondary" icon="shield-outline" onPress={() => router.push('/concern')} />
      ) : null}
      {profile.account_type === 'owner' || profile.account_type === 'homeowner' ? (
        <LinkText label="Your plan" hint="See your plan or choose another" onPress={() => router.push('/plan')} />
      ) : null}
      {profile.account_type === 'manager' ? (
        <LinkText label="Agency plan" hint="Pay for your landlords’ properties in one plan" onPress={() => router.push('/agency')} />
      ) : null}
      {profile.account_type !== 'manager' && profile.account_type !== 'team_member' && profile.account_type !== 'admin' ? (
        <LinkText label="Reviews about me" onPress={() => router.push('/reviews/mine')} />
      ) : null}
      <LinkText label="Privacy notice (draft)" onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })} />
      <LinkText label="Terms of use (draft)" onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })} />
      <LinkText
        label="Ask us to delete my account"
        hint="Opens an email to Beyond DIY support"
        onPress={() => void Linking.openURL('mailto:privacy@example.com?subject=Delete%20my%20Beyond%20DIY%20account')}
      />
      <Button label="Sign out" kind="secondary" onPress={confirmSignOut} loading={busy} />
    </>
  );
}
