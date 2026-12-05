import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { supabase, supabaseConfigured } from './supabase';

export type AccountType =
  | 'owner'
  | 'manager'
  | 'tenant'
  | 'homeowner'
  | 'tradesperson'
  | 'worker'
  | 'team_member'
  | 'admin';

/** Account types people can choose at sign-up (team_member and admin are set by admin only). */
export type SignUpType = Exclude<AccountType, 'team_member' | 'admin'>;

export type Profile = {
  id: string;
  account_type: AccountType;
  full_name: string;
  email: string;
  phone: string | null;
  wants_hmo_tools: boolean;
};

type AuthState = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setProfileError(null);
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('id, account_type, full_name, email, phone, wants_hmo_tools')
      .eq('id', s.user.id)
      .maybeSingle();
    if (error || !data) {
      setProfile(null);
      setProfileError('We could not load your account. Check your connection and try again.');
      return;
    }
    setProfile(data as Profile);
    setProfileError(null);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (mounted) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // Load outside the callback to avoid a Supabase deadlock.
      setTimeout(() => {
        void loadProfile(s);
      }, 0);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      profile,
      profileError,
      refreshProfile: () => loadProfile(session),
      signOut: async () => {
        await supabase.auth.signOut();
      },
    }),
    [ready, session, profile, profileError, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Where each account type lands after signing in. */
export function homeFor(type: AccountType | undefined): string {
  switch (type) {
    case 'owner':
      return '/owner/properties';
    case 'manager':
      return '/manager/landlords';
    case 'tenant':
      return '/tenant/report';
    case 'homeowner':
      return '/homeowner/home';
    case 'tradesperson':
      return '/trade/jobs';
    case 'worker':
      return '/worker/jobs';
    case 'team_member':
      return '/team/properties';
    case 'admin':
      return '/admin/plans';
    default:
      return '/no-access';
  }
}
