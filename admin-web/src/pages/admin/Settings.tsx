import { useState } from 'react';

import { Alert, Badge, Button, Card, LoadState, Table } from '../../components/ui';
import { loadDiscounts, rpc, type ChangeRow, type Discount, type Setting } from '../../lib/api';
import { friendly } from '../../lib/errors';
import { label, readPercent, when } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

const PERIOD: Record<string, string> = { three_months: '3 months', six_months: '6 months', annual: '12 months', monthly: 'Monthly' };

function DiscountRow({ d, onSaved }: { d: Discount; onSaved: (m: string) => void }) {
  const [v, setV] = useState(String(d.discount_bps / 100));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    const bps = readPercent(v);
    if (bps == null || Number.isNaN(bps)) return setErr('Enter a percentage like 10 or 12.5');
    setBusy(true);
    setErr(null);
    try {
      await rpc('admin_set_discount', { p_period: d.billing_period, p_discount_bps: bps });
      onSaved(`✓ ${PERIOD[d.billing_period]} discount is now ${bps / 100}%.`);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr>
      <td>{PERIOD[d.billing_period] ?? d.billing_period}</td>
      <td>
        <input aria-label={`${PERIOD[d.billing_period]} discount percent`} value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" style={{ width: 80 }} /> %
        {err ? <div className="small" style={{ color: 'var(--emergency)' }}>{err}</div> : null}
      </td>
      <td><Button kind="secondary" busy={busy} onClick={() => void save()}>Save</Button></td>
    </tr>
  );
}

/** A plain-English hint for settings whose numbers mean something special. */
function hint(key: string): string | null {
  if (key.endsWith('_bps')) return '100 = 1%';
  if (key.endsWith('_pence')) return '100 = £1';
  if (key === 'not_on_list_mode') return '0 = never pause · 1 = ask “Who came?” · 2 = pause at once';
  if (key === 'assistant_daily_limit') return 'AI questions per person per day (0 = AI off; fixed answers still work)';
  if (key === 'who_came_minutes') return 'Minutes to answer “Who came?” (15–1440)';
  if (['plan_limits_enforced', 'video_triage_required'].includes(key)) return '1 = on, 0 = off';
  return null;
}

function SettingRow({ s, onSaved }: { s: Setting; onSaved: (m: string) => void }) {
  const [v, setV] = useState(String(s.int_value));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const locked = s.key === 'staff_mfa_required';
  async function save() {
    if (!/^\d{1,8}$/.test(v.trim())) return setErr('Whole number from 0');
    setBusy(true);
    setErr(null);
    try {
      await rpc('admin_set_setting', { p_key: s.key, p_value: Number(v.trim()) });
      onSaved(`✓ ${label(s.key)} saved.`);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr>
      <td><strong>{label(s.key)}</strong><br /><span className="small muted">{s.description}</span>{hint(s.key) ? <><br /><span className="small">{hint(s.key)}</span></> : null}</td>
      <td>
        {locked ? <Badge tone={s.int_value ? 'verified' : 'attention'}>{s.int_value ? 'On' : 'Off'}</Badge> : (
          <input aria-label={label(s.key)} value={v} onChange={(e) => setV(e.target.value)} inputMode="numeric" style={{ width: 110 }} />
        )}
        {err ? <div className="small" style={{ color: 'var(--emergency)' }}>{err}</div> : null}
      </td>
      <td>{locked ? <span className="small muted">SQL editor only</span> : <Button kind="secondary" busy={busy} disabled={v === String(s.int_value)} onClick={() => void save()}>Save</Button>}</td>
    </tr>
  );
}

export default function Settings() {
  const discounts = useAsync(loadDiscounts);
  const settings = useAsync(() => rpc<Setting[]>('admin_settings'));
  const log = useAsync(() => rpc<ChangeRow[]>('admin_change_log', { p_limit: 50 }));
  const [msg, setMsg] = useState<string | null>(null);
  const saved = (m: string) => { setMsg(m); discounts.reload(); settings.reload(); log.reload(); };

  return (
    <>
      <h1>Settings</h1>
      <p className="muted">Changes take effect straight away and are recorded below.</p>
      {msg ? <Alert tone="verified">{msg}</Alert> : null}
      <Card title="Discount for paying ahead">
        <LoadState loading={discounts.loading && !discounts.data} error={discounts.error} onRetry={discounts.reload}>
          <Table head={['Pay for', 'Discount', '']}>
            {(discounts.data ?? []).filter((d) => d.billing_period !== 'monthly').map((d) => <DiscountRow key={`${d.billing_period}-${d.discount_bps}`} d={d} onSaved={saved} />)}
          </Table>
        </LoadState>
      </Card>
      <Card title="App settings">
        <LoadState loading={settings.loading && !settings.data} error={settings.error} onRetry={settings.reload}>
          <Table head={['Setting', 'Value', '']}>
            {(settings.data ?? []).map((s) => <SettingRow key={`${s.key}-${s.int_value}`} s={s} onSaved={saved} />)}
          </Table>
        </LoadState>
      </Card>
      <Card title="Change log (prices, offers, settings)">
        <LoadState loading={log.loading && !log.data} error={log.error} onRetry={log.reload}>
          <Table head={['When', 'Who', 'What', 'Changed']}>
            {(log.data ?? []).map((c, i) => (
              <tr key={i}><td>{when(c.changed_at)}</td><td>{c.changed_by}</td><td>{label(c.action.toLowerCase())} {label(c.what)}</td><td className="small">{c.fields.join(', ') || '—'}</td></tr>
            ))}
          </Table>
        </LoadState>
      </Card>
    </>
  );
}
