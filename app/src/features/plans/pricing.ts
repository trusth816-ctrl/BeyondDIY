/**
 * Plan price maths. Matches private.period_total in the database exactly
 * (whole pence, discount in basis points, rounded half up), so the price on
 * screen is the price that's recorded.
 */
import { pctRound } from '@/lib/money';

export type Period = 'monthly' | 'three_months' | 'six_months' | 'annual';

export const PERIOD_LABEL: Record<Period, string> = {
  monthly: 'Monthly',
  three_months: '3 months',
  six_months: '6 months',
  annual: '12 months',
};

/** Total for a number of months after a discount. */
export function periodTotal(monthlyPence: number, months: number, discountBps: number): number {
  return pctRound(monthlyPence * months, 10000 - discountBps);
}

/** Agency monthly price: price per property, but never below the minimum. */
export function agencyMonthly(properties: number, perPropertyPence: number, minMonthlyPence: number): number {
  return Math.max(minMonthlyPence, perPropertyPence * Math.max(0, properties));
}

/** Monthly price with extra properties above the plan's limit (HMO Pro: £1.50 each above 40). */
export function monthlyWithExtras(monthlyPence: number, properties: number, propertyMax: number | null, extraPence: number | null): number {
  if (propertyMax == null || extraPence == null) return monthlyPence;
  return monthlyPence + Math.max(0, properties - propertyMax) * extraPence;
}

/**
 * Reads pounds typed by super admin ("0", "9.99", "£1,250") into pence.
 * Unlike quotes, zero is allowed (free plans). Returns null if invalid.
 */
export function parsePriceAllowZero(input: string): number | null {
  const s = input.replace(/[£,\s]/g, '');
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** "£9.99" style for pence, or "£0" for free. */
export function poundsInput(pence: number | null): string {
  if (pence == null) return '';
  return pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2);
}
