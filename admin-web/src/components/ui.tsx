import { useState, type ReactNode } from 'react';

export function Button({
  children, onClick, kind = 'primary', busy, disabled, type = 'button',
}: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; busy?: boolean; disabled?: boolean; type?: 'button' | 'submit' }) {
  return (
    <button type={type} className={`btn btn-${kind}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? 'Working…' : children}
    </button>
  );
}

export function Card({ children, title, actions, tone }: { children: ReactNode; title?: ReactNode; actions?: ReactNode; tone?: 'attention' | 'emergency' }) {
  return (
    <section className={`card ${tone ? `card-${tone}` : ''}`}>
      {title || actions ? (
        <div className="card-head">
          {title ? <h2>{title}</h2> : <span />}
          {actions ? <div className="row">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Badge({ children, tone = 'teal' }: { children: ReactNode; tone?: 'teal' | 'attention' | 'emergency' | 'verified' | 'grey' | 'navy' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Field({
  label, value, onChange, type = 'text', hint, multiline, placeholder, autoComplete, inputMode, maxLength,
}: {
  label: string; value: string; onChange: (v: string) => void; type?: string; hint?: string; multiline?: boolean;
  placeholder?: string; autoComplete?: string; inputMode?: 'text' | 'numeric' | 'decimal' | 'email'; maxLength?: number;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {multiline ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} rows={4} />
      ) : (
        <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} maxLength={maxLength} />
      )}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function Select<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export function Alert({ children, tone = 'emergency' }: { children: ReactNode; tone?: 'emergency' | 'verified' | 'attention' | 'tint' }) {
  return <div role={tone === 'emergency' ? 'alert' : 'status'} className={`alert alert-${tone}`}>{children}</div>;
}

export function Loading() {
  return <p className="muted" role="status">Loading…</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="muted empty">{children}</p>;
}

export function LoadState({ loading, error, onRetry, children }: { loading: boolean; error: string | null; onRetry: () => void; children: ReactNode }) {
  if (error) return <Alert>{error} <button className="link" onClick={onRetry}>Try again</button></Alert>;
  if (loading) return <Loading />;
  return <>{children}</>;
}

/**
 * Asks why before an action that needs a reason (suspending, lifting, opening documents, viewing details).
 * The reason is saved with the action in the audit trail.
 */
export function ReasonButton({
  children, title, kind = 'secondary', min = 5, onConfirm, hint,
}: { children: ReactNode; title: string; kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; min?: number; onConfirm: (reason: string) => Promise<void>; hint?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (reason.trim().length < min) return setError(`Write at least ${min} characters.`);
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      setOpen(false);
      setReason('');
    } catch (e) {
      setError((e as Error).message || 'That didn’t work.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <Button kind={kind} onClick={() => setOpen(true)}>{children}</Button>;
  return (
    <div className="reason">
      <strong>{title}</strong>
      <Field label="Reason (saved in the audit log)" value={reason} onChange={setReason} multiline maxLength={1000} hint={hint} />
      {error ? <Alert>{error}</Alert> : null}
      <div className="row">
        <Button kind={kind === 'danger' ? 'danger' : 'primary'} onClick={() => void go()} busy={busy}>Confirm</Button>
        <Button kind="ghost" onClick={() => { setOpen(false); setError(null); }}>Cancel</Button>
      </div>
    </div>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
