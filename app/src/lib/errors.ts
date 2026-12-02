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
  // Part 8: evidence, closing, reviews
  'Evidence must be stored',
  'A job can have up to 40 evidence files',
  'This job is not open for evidence',
  'Before closing, add:',
  'Upload the supplier invoice for the parts first',
  'The job cannot be closed at this stage',
  'Only photos (JPEG, PNG, HEIC) and PDFs',
  'That file is over 10 MB',
  'Reviews are only possible after a completed, paid job',
  'You have already reviewed this job',
  'There is no tenant on this job',
  'Only the person reviewed can reply',
  'You have already replied',
  'Write a reply of up to 1000 characters',
  'Review not found',
  // Part 8.1: video triage, video fix, ask again
  'Do the video call first',
  'Start the video call first',
  'The video call outcome has already been recorded',
  'The owner hasn',
  'Choose an outcome',
  'Only the property owner can agree prices',
  'This report is closed',
  'The video call has already happened',
  'There is nothing to confirm',
  'You can ask again only after',
  'There is already an open request for this problem',
  'Video calls are only available while the job is open',
  'Choose 1 to 5 stars',
  // Part 9: verification and workers
  'Only tradespeople and workers are verified',
  'Unknown step',
  'Your business owner covers this step',
  'Details are not valid',
  'You have already signed the agreement',
  'Files must be your own uploads',
  'Choose your ID document',
  'Add your ID photo(s) and a selfie',
  'Enter the 9-character share code',
  'Enter a valid date of birth',
  'Enter the insurer and policy number',
  'Choose the cover limit',
  'Check the cover dates',
  'Add the insurance certificate',
  // Part 10: managers
  'Only the lead owner can add managers',
  'Choose properties from your own list',
  "You can't add yourself as a manager",
  'This person is already invited or managing for you',
  'This manager is not active',
  'Request not found',
  'Invite not found',
  'Enter a valid email address',
  'Only manager accounts can do this',
  'Choose the scheme',
  'Workers only add a Gas Safe registration',
  'A Gas Safe number has 6 or 7 digits',
  'Enter the licence or member number',
  'The expiry date must be in the future',
  'Add a photo of the card',
  'The certificate must be from the last 12 months',
  'Share the certificate with us first',
  'Enter the name, relationship and contact',
  'Your reference must agree to be contacted',
  'Choose how you trade',
  'A UTR has 10 digits',
  'Check the VAT number',
  'Enter the Companies House number',
  'Choose the trades you do',
  'Unknown trade',
  'Tick every point to sign',
  'Fill in "Business and payouts" first',
  'Choose a role',
  'Enter their full name',
  'A business can have up to 20 workers',
  'You have already invited this email',
  'Enter a valid email address',
  'Only a worker with a verified Gas Safe registration',
  'You already work for another business',
  'Invite not found',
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
