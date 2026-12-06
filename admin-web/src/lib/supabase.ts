import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** True for a secret key: new-style "sb_secret_…" or an old-style key whose role is service_role. */
function isSecretKey(k: string): boolean {
  if (/sb_secret_|service_role/.test(k)) return true;
  const part = k.split('.')[1];
  if (!part) return false;
  try {
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string };
    return json.role !== 'anon';
  } catch {
    return true; // can't read it, so don't trust it
  }
}

/** True when the .env file is filled in correctly. */
export const configured = !!url && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && !!key && !isSecretKey(key);

// Refuse a secret key outright: it would bypass every database rule if it reached a browser.
if (key && isSecretKey(key)) {
  throw new Error('A secret Supabase key was found. Use the publishable key only.');
}

/**
 * Staff sessions live in this browser tab only (sessionStorage): closing the tab signs you out,
 * and nothing stays on a shared computer.
 */
export const supabase = createClient(url ?? 'https://placeholder.supabase.co', key ?? 'placeholder', {
  auth: {
    storage: typeof window !== 'undefined' ? window.sessionStorage : undefined,
    storageKey: 'bd-staff-auth',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
