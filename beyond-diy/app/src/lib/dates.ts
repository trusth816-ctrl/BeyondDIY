/** UK dates: people type DD/MM/YYYY; the database stores YYYY-MM-DD. */

/** Adds the slashes as people type: "01122026" -> "01/12/2026". */
export function maskDate(input: string): string {
  const d = input.replace(/[^0-9]/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** "01/12/2026" -> "2026-12-01", or null if it is not a real date. */
export function ukToIso(uk: string): string | null {
  const m = uk.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > last) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/** "2026-12-01" -> "01/12/2026". */
export function isoToUk(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Whole days from today until the date (negative if past). */
export function daysUntil(iso: string): number {
  const target = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - today) / 86_400_000);
}

export type ExpiryState = { label: string; tone: 'teal' | 'attention' | 'grey' };

/** How a certificate's expiry is shown. Amber = needs attention. (Red is kept for emergencies.) */
export function expiryState(iso: string | null | undefined): ExpiryState {
  if (!iso) return { label: 'No expiry date', tone: 'grey' };
  const days = daysUntil(iso);
  if (days < 0) return { label: `Expired ${isoToUk(iso)}`, tone: 'attention' };
  if (days <= 60) return { label: `Due in ${days} ${days === 1 ? 'day' : 'days'}`, tone: 'attention' };
  return { label: `Valid to ${isoToUk(iso)}`, tone: 'teal' };
}
