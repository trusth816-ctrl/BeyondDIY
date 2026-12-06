type DbError = { message?: string; code?: string };

/**
 * What staff see when something fails. Messages written by our own database rules (code P0001)
 * are safe and helpful, so they are shown as they are. Anything else gets a plain message.
 */
export function friendly(err: unknown, fallback = 'That didn’t work. Please try again.'): string {
  const e = err as DbError | null;
  if (!e) return fallback;
  if (e.code === 'P0001' && e.message) return e.message;
  if (e.code === '42501') return 'You don’t have permission for that. If you just signed in, finish the two-factor step.';
  if (typeof e.message === 'string' && /fetch|network/i.test(e.message)) return 'No connection. Check the internet and try again.';
  if (typeof e.message === 'string' && /invalid login credentials/i.test(e.message)) return 'Email or password is wrong.';
  if (typeof e.message === 'string' && /invalid.*(totp|code)|verification failed/i.test(e.message)) return 'That code didn’t work. Try the newest code from your app.';
  return fallback;
}
