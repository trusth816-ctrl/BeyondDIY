/**
 * Turn technical errors into plain-English messages.
 * Raw database or network errors are never shown to users (they can leak details).
 */
type ErrorLike = { message?: string; code?: string; status?: number } | null | undefined;

const KNOWN: { test: RegExp; message: string }[] = [
  { test: /invalid login credentials/i, message: 'That email and password do not match. Check them and try again.' },
  { test: /email not confirmed/i, message: 'Please confirm your email first. We sent you a 6-digit code.' },
  { test: /token has expired|otp.*expired|invalid.*otp|token.*invalid/i, message: 'That code is wrong or has expired. Ask for a new one.' },
  { test: /rate limit|too many requests|security purposes/i, message: 'Too many attempts. Please wait a few minutes and try again.' },
  { test: /password should be at least|weak password|password.*characters/i, message: 'Choose a longer password (at least 12 characters).' },
  { test: /user already registered/i, message: 'An account with this email may already exist. Try signing in.' },
  {
    test: /invalid path specified in request url|invalid api key|no api key found/i,
    message: 'The app can’t reach Supabase. Check the URL and publishable key in .env.local, then restart with: npx expo start --clear',
  },
  { test: /network request failed|fetch failed|failed to fetch/i, message: 'No connection. Check your internet and try again.' },
  { test: /accept the privacy notice|consent/i, message: 'Please accept the privacy notice and terms to continue.' },
  {
    test: /database error saving new user/i,
    message: 'We could not create your account. Check both boxes are ticked, then try again. If it keeps happening, contact us.',
  },
  { test: /invalid account type/i, message: 'That account type is not available.' },
  { test: /^not allowed$/i, message: 'You don’t have access to this. If you think that’s wrong, contact your landlord.' },
];

/** Messages written for users in our own database functions are safe to show as they are. */
const SAFE_DB_MESSAGES = [
  'Too many attempts',
  'That code is not valid',
  'Only tenant accounts can use an invite code',
  'This tenancy is no longer available',
  'Welcome to your new home',
  'Pets are not allowed',
  // Part 5: reports
  'You have sent a lot of reports',
  'A report can have up to 6 photos',
  'Photos can only be added to open reports',
  'This job is finished',
  'Only reports that are waiting for approval',
  'This report has already been decided',
  'Choose a category',
  'Choose a specific category',
  'Only photos (JPEG',
  'That photo is over 10 MB',
  'The report was not saved',
  // Part 6: dispatch
  'This job is not waiting for a tradesperson',
  'We have tried 10 times',
  'Arrival time must be',
  'You have already arrived',
  'This job is finished',
  'This offer has expired',
  'This job is no longer available',
  'Your account is not verified yet',
  'You can take jobs once',
  'The address is shown after you accept',
  'This worker has not passed verification',
  'This job already has a category',
  // Part 7: quotes and payments
  'Choose when you can attend',
  'Keep the note under 500',
  'Only a quote that is waiting',
  'Only the landlord can approve prices',
  'Please read and accept how disputes',
  'This quote has already been decided',
  'The standard rule applies only',
  'No held service fee',
  'A service fee quote can only',
  'A parts quote can only',
  'A service fee quote has exactly one line',
  'Add between 1 and 50 lines',
  'The quote total must be',
  'VAT amount is not valid',
];

export function friendlyError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = err as ErrorLike;
  const msg = e?.message ?? (typeof err === 'string' ? err : '');
  if (!msg) return fallback;
  const safe = SAFE_DB_MESSAGES.find((s) => msg.startsWith(s));
  if (safe) return msg;
  const known = KNOWN.find((k) => k.test.test(msg));
  if (known) return known.message;
  if (__DEV__) console.warn('[unhandled error]', msg);
  return fallback;
}
