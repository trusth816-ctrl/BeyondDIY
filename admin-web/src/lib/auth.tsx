import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { rpc, type StaffMe } from './api';
import { supabase } from './supabase';

/** Where a staff member is in signing in. The dashboard always needs two-factor, even before the database switch is on. */
export type Stage = 'loading' | 'signed_out' | 'not_staff' | 'mfa_enrol' | 'mfa_verify' | 'ready';

type Ctx = {
  stage: Stage;
  session: Session | null;
  staff: StaffMe | null;
  factorId: string | null;
  refresh: () => Promise<void>;
  signOut: (reason?: string) => Promise<void>;
  notice: string | null;
};

const AuthContext = createContext<Ctx | null>(null);
const IDLE_MINUTES = 30;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<StaffMe | null>(null);
  const [stage, setStage] = useState<Stage>('loading');
  const [factorId, setFactorId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lastActive = useRef(Date.now());

  const work = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s) {
      setStaff(null);
      setStage('signed_out');
      return;
    }
    try {
      const rows = await rpc<StaffMe[]>('staff_me');
      const me = rows[0] ?? null;
      setStaff(me);
      if (!me) {
        setStage('not_staff');
        return;
      }
      const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal.data?.currentLevel === 'aal2') {
        setStage('ready');
        return;
      }
      const factors = await supabase.auth.mfa.listFactors();
      const verified = factors.data?.totp?.find((f) => f.status === 'verified') ?? null;
      setFactorId(verified?.id ?? null);
      setStage(verified ? 'mfa_verify' : 'mfa_enrol');
    } catch {
      setStage('not_staff');
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => void work(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      // Run outside the auth callback (Supabase advises against awaiting inside it).
      setTimeout(() => void work(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [work]);

  const signOut = useCallback(async (reason?: string) => {
    await supabase.auth.signOut();
    setNotice(reason ?? null);
  }, []);

  // Sign out after 30 minutes without any activity.
  useEffect(() => {
    if (!session) return;
    const touch = () => (lastActive.current = Date.now());
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActive.current > IDLE_MINUTES * 60_000) void signOut('You were signed out after 30 minutes without activity.');
    }, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
    };
  }, [session, signOut]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await work(data.session);
  }, [work]);

  const value = useMemo(() => ({ stage, session, staff, factorId, refresh, signOut, notice }), [stage, session, staff, factorId, refresh, signOut, notice]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Ctx {
  const c = useContext(AuthContext);
  if (!c) throw new Error('useAuth must be inside AuthProvider');
  return c;
}

export const isAdmin = (s: StaffMe | null) => s?.role === 'admin' || s?.role === 'super_admin';
export const isSuper = (s: StaffMe | null) => s?.role === 'super_admin';
