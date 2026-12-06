import { Link } from 'react-router';

import { LoadState } from '../components/ui';
import { rpc, type Overview } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync } from '../lib/use-async';

export default function Home() {
  const { staff } = useAuth();
  const q = useAsync(async () => (await rpc<Overview[]>('staff_overview'))[0] ?? null);
  const o = q.data;
  const tile = (to: string, n: number | null | undefined, text: string, tone?: 'warn' | 'bad') => (
    <Link to={to} className={`tile ${tone && n ? tone : ''}`}>
      <b>{n ?? '—'}</b>
      {text}
    </Link>
  );
  return (
    <>
      <h1>Good to see you, {staff?.full_name.split(' ')[0]}</h1>
      <p className="muted">What needs attention today.</p>
      <LoadState loading={q.loading && !o} error={q.error} onRetry={q.reload}>
        {o ? (
          <div className="grid">
            {tile('/concerns', o.urgent_concerns, 'Urgent concerns', 'bad')}
            {tile('/concerns', o.open_concerns, 'Open concerns', 'warn')}
            {tile('/suspensions', o.paused_now, 'Paused or suspended now', 'warn')}
            {tile('/suspensions', o.appeals_open, 'Asking us to look again', 'warn')}
            {tile('/verification', o.verifications_waiting, 'Verifications waiting', 'warn')}
            {tile('/verification', o.credentials_expiring, 'Insurance / Gas Safe expiring in 30 days', 'warn')}
            {tile('/lookup', o.emergencies_open, 'Emergency jobs open', 'bad')}
            {tile('/lookup', o.jobs_today, 'Jobs today')}
            {tile('/lookup', o.avg_minutes_to_accept, 'Average minutes to find a tradesperson (30 days)')}
          </div>
        ) : null}
      </LoadState>
    </>
  );
}
