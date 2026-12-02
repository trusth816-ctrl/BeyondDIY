/** Input checks shared by the sign-up and sign-in screens. The database checks again. */

export const PASSWORD_MIN = 12;
export const PRIVACY_NOTICE_VERSION = 'draft-2026-11';
export const TERMS_VERSION = 'draft-2026-11';

const INVITE_ALPHABET = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

export function cleanEmail(v: string): string {
  return v.trim().toLowerCase();
}

export function emailError(v: string): string | null {
  const e = cleanEmail(v);
  if (!e) return 'Enter your email.';
  if (e.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e)) return 'Enter a valid email address.';
  return null;
}

export function passwordError(v: string): string | null {
  if (v.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (v.length > 72) return 'Use 72 characters or fewer.';
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) return 'Use letters and at least one number.';
  return null;
}

export function nameError(v: string): string | null {
  const n = v.trim();
  if (!n) return 'Enter your full name.';
  if (n.length > 120) return 'Use 120 characters or fewer.';
  return null;
}

/** Accepts "k7m2-qx9p", "K7M2 QX9P" etc. Returns the 8 characters, or null. */
export function normaliseInviteCode(v: string): string | null {
  const c = v.toUpperCase().replace(/[\s-]/g, '');
  return INVITE_ALPHABET.test(c) ? c : null;
}

/** Shows an 8-character code as "K7M2-QX9P" so it is easier to read out. */
export function formatInviteCode(c: string): string {
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function otpError(v: string): string | null {
  return /^[0-9]{6,8}$/.test(v.trim()) ? null : 'Enter the code from the email.';
}
