/**
 * Money is always whole pence (integers) and commission is in basis points
 * (800 = 8%). These match the database exactly, so the app never shows a
 * different figure from the one that is charged.
 */

/** Same as private.pct_round in the database: nearest penny, half up. */
export function pctRound(amountPence: number, bps: number): number {
  return Math.floor((amountPence * bps + 5000) / 10000);
}

/** "£86.40". Negative amounts are shown as "−£5.00". */
export function formatPence(pence: number): string {
  const sign = pence < 0 ? '−' : '';
  const abs = Math.abs(Math.round(pence));
  const pounds = Math.floor(abs / 100).toLocaleString('en-GB');
  return `${sign}£${pounds}.${String(abs % 100).padStart(2, '0')}`;
}

/** "8%" or "7.5%". */
export function formatBps(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export const MAX_QUOTE_PENCE = 10_000_000; // £100,000, same as the database

/**
 * Reads what someone typed as pounds ("80", "80.5", "£1,250.00") and returns
 * pence, or null if it isn't a valid amount. No maths on floats.
 */
export function parsePounds(input: string): number | null {
  const s = input.replace(/[£,\s]/g, '');
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const pence = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (pence <= 0 || pence > MAX_QUOTE_PENCE) return null;
  return pence;
}

/** What the landlord pays for a price: the tradesperson's full price plus commission on top. */
export function withCommission(subtotalPence: number, bps: number) {
  const commission = pctRound(subtotalPence, bps);
  return { subtotal: subtotalPence, commission, total: subtotalPence + commission };
}

/** The standard dispute rule, same sums as the database (for illustrating it before payment). */
export function disputeSplit(subtotalPence: number, totalPaidPence: number, keepBps: number, commissionBps: number) {
  const kept = pctRound(subtotalPence, keepBps);
  const platform = pctRound(kept, commissionBps);
  return { kept, tradesperson: kept - platform, platform, refunded: totalPaidPence - kept };
}
