import { Redirect } from 'expo-router';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { Button } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';
import { supabaseConfigured } from '@/lib/supabase';

/** The front door: sends people to the welcome screen or their own home. */
export default function Index() {
  const { session, profile, profileError, refreshProfile, signOut } = useAuth();

  if (!supabaseConfigured) {
    return (
      <Screen title="Setup needed">
        <ErrorState message="The app is not connected to Supabase yet. Add your project URL and publishable key to the .env.local file, then restart Expo (see README-PART-1, Step 6)." />
      </Screen>
    );
  }

  if (!session) return <Redirect href="/welcome" />;

  if (profileError) {
    return (
      <Screen title="Beyond DIY">
        <ErrorState message={profileError} onRetry={() => void refreshProfile()} />
        <Button label="Sign out" kind="secondary" onPress={() => void signOut()} />
      </Screen>
    );
  }

  if (!profile) {
    return (
      <Screen title="Beyond DIY">
        <LoadingState label="Opening your account" />
      </Screen>
    );
  }

  return <Redirect href={homeFor(profile.account_type)} />;
}
