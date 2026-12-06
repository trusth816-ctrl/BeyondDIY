/** "£9.99" from pence. */
export function pounds(pence: number | null | undefined): string {
  if (pence == null) return '—';
  const sign = pence < 0 ? '−' : '';
  const abs = Math.abs(Math.round(pence));
  return `${sign}£${Math.floor(abs / 100).toLocaleString('en-GB')}.${String(abs % 100).padStart(2, '0')}`;
}

/** "9.99" for a price box, or "" for blank. */
export function poundsInput(pence: number | null | undefined): string {
  if (pence == null) return '';
  return pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2);
}

/** Reads "9.99", "£1,250" or "0" into pence. null = blank, NaN = not a price. */
export function readPounds(v: string): number | null {
  const s = v.replace(/[£,\s]/g, '');
  if (s === '') return null;
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : NaN;
}

/** Reads a whole number. null = blank, NaN = not a number. */
export function readInt(v: string): number | null {
  const s = v.trim();
  if (s === '') return null;
  return /^\d{1,7}$/.test(s) ? Number(s) : NaN;
}

/** "8" or "7.5" (%) into basis points. null = blank, NaN = invalid. */
export function readPercent(v: string): number | null {
  const s = v.trim();
  if (s === '') return null;
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : NaN;
}

export const pct = (bps: number | null | undefined) => (bps == null ? 'default' : `${bps / 100}%`);

export function when(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function day(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const label = (s: string | null | undefined) => (s ? s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : '—');

/** A CSV file the browser downloads. Cells are quoted, and formula-like text is neutralised. */
export function downloadCsv(name: string, rows: (string | number | null)[][]): void {
  const cell = (v: string | number | null) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  };
  const blob = new Blob([rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
