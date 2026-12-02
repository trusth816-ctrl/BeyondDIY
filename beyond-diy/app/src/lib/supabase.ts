import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

/**
 * Only the PUBLIC project URL and PUBLISHABLE key belong in the app.
 * They are safe to ship: the database rules (Row Level Security) protect the data.
 * NEVER put the database password, service_role key or secret key in this app.
 */
/**
 * Tidy the project URL: people often paste it with "/rest/v1/" or a trailing
 * slash from the dashboard, which makes every request fail.
 */
function cleanProjectUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  const match = trimmed.match(/^https:\/\/[a-z0-9-]+\.supabase\.(co|in|net)/i);
  return match ? match[0].toLowerCase() : trimmed.replace(/\/+$/, '');
}

const url = cleanProjectUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim().replace(/^["']|["']$/g, '');

export const supabaseConfigured = Boolean(url && key && url.startsWith('https://'));

if (key && /service_role|sb_secret_/i.test(key)) {
  // Fail loudly if a secret key is ever pasted into the app by mistake.
  throw new Error('A SECRET Supabase key was put in the app. Use the publishable key only.');
}

/**
 * Sessions are kept in the phone's secure storage (iOS Keychain / Android Keystore),
 * not in plain storage. Values are split into chunks because some iOS versions
 * reject secure-store values larger than about 2 KB.
 */
const CHUNK = 1800;
const prefix = (k: string) => `bd.${k.replace(/[^A-Za-z0-9._-]/g, '_')}`;
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const secureChunkedStorage = {
  async getItem(k: string): Promise<string | null> {
    const base = prefix(k);
    const countRaw = await SecureStore.getItemAsync(`${base}.n`, options);
    if (!countRaw) return null;
    const count = Number(countRaw);
    if (!Number.isInteger(count) || count < 1 || count > 50) return null;
    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const part = await SecureStore.getItemAsync(`${base}.${i}`, options);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join('');
  },
  async setItem(k: string, value: string): Promise<void> {
    const base = prefix(k);
    await secureChunkedStorage.removeItem(k);
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i += 1) {
      await SecureStore.setItemAsync(`${base}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), options);
    }
    await SecureStore.setItemAsync(`${base}.n`, String(count), options);
  },
  async removeItem(k: string): Promise<void> {
    const base = prefix(k);
    const countRaw = await SecureStore.getItemAsync(`${base}.n`, options);
    const count = Number(countRaw ?? 0);
    for (let i = 0; i < Math.min(count, 50); i += 1) {
      await SecureStore.deleteItemAsync(`${base}.${i}`, options);
    }
    await SecureStore.deleteItemAsync(`${base}.n`, options);
  },
};

// In a web browser there is no secure store. The session is kept in this tab only
// (sessionStorage): it survives a page refresh but is wiped when the tab is closed.
// If the browser blocks storage (e.g. some private modes), it falls back to memory.
const memory = new Map<string, string>();
function tabStore(): Storage | null {
  try {
    const s = globalThis.sessionStorage;
    const probe = '__bd_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
const tab = Platform.OS === 'web' ? tabStore() : null;
const webStorage = {
  getItem: async (k: string) => (tab ? tab.getItem(prefix(k)) : (memory.get(k) ?? null)),
  setItem: async (k: string, v: string) => {
    if (tab) tab.setItem(prefix(k), v);
    else memory.set(k, v);
  },
  removeItem: async (k: string) => {
    if (tab) tab.removeItem(prefix(k));
    else memory.delete(k);
  },
};
export const supabase = createClient(url ?? 'https://not-configured.invalid', key ?? 'not-configured', {
  auth: {
    storage: Platform.OS === 'web' ? webStorage : secureChunkedStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh sign-in tokens only while the app is open.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Small secure helpers for short values, e.g. an invite code typed before sign-up. */
export const secureValue = {
  get: (k: string) => (Platform.OS === 'web' ? webStorage.getItem(k) : SecureStore.getItemAsync(prefix(k), options)),
  set: (k: string, v: string) =>
    Platform.OS === 'web' ? webStorage.setItem(k, v) : SecureStore.setItemAsync(prefix(k), v, options),
  remove: (k: string) =>
    Platform.OS === 'web' ? webStorage.removeItem(k) : SecureStore.deleteItemAsync(prefix(k), options),
};
