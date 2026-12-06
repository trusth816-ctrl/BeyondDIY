import { Link } from 'react-router';

import { Alert, Badge, LoadState, ReasonButton, Table } from '../components/ui';
import { rpc, type SuspensionRow } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { day, when } from '../lib/format';
import { useAsync } from '../lib/use-async';

export default function Suspensions() {
  const { staff } = useAuth();
  const q = useAsync(() => rpc<SuspensionRow[]>('staff_suspensions'));
  return (
    <>
      <h1>Paused and suspended</h1>
      <p className="muted">Automatic pauses first. To suspend someone new, find them in Look up.</p>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        <Table head={['Who', 'Type', 'Why', 'Since', 'Until', 'Asking to look again', '']}>
          {(q.data ?? []).map((s) => (
            <tr key={`${s.source}-${s.id}`}>
              <td>{s.who ?? '—'}<br /><span className="small muted">{s.account_type}</span></td>
              <td>
                <Badge tone={s.kind === 'pause' ? 'attention' : 'emergency'}>{s.kind === 'pause' ? 'Paused' : 'Suspended'}</Badge>
                <br /><span className="small muted">{s.source === 'auto' ? 'Automatic' : s.source === 'who_came' ? 'No “Who came?” answer' : 'By staff'}</span>
              </td>
              <td>{s.reason}{s.concern_id ? <><br /><Link to={`/concerns/${s.concern_id}`} className="small">See the report</Link></> : null}</td>
              <td>{when(s.starts_at)}</td>
              <td>{s.ends_at ? day(s.ends_at) : 'Until lifted'}</td>
              <td>{s.appeal ? <span className="small">“{s.appeal}”</span> : '—'}</td>
              <td>
                {isAdmin(staff) && s.source !== 'who_came' ? (
                  <ReasonButton title={`Lift for ${s.who ?? 'this account'}`} onConfirm={async (r) => {
                    try { await rpc('staff_lift_suspension', { p_id: s.id, p_reason: r }); q.reload(); } catch (e) { throw new Error(friendly(e)); }
                  }}>Lift</ReasonButton>
                ) : s.source === 'who_came' ? <span className="small muted">Ends when they answer, or close the report</span> : null}
              </td>
            </tr>
          ))}
        </Table>
        {q.data?.length === 0 ? <Alert tone="verified">Nobody is paused or suspended.</Alert> : null}
      </LoadState>
    </>
  );
}
