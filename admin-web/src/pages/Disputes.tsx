import { LoadState, Table } from '../components/ui';
import { rpc, type DisputeRow } from '../lib/api';
import { pounds, when } from '../lib/format';
import { useAsync } from '../lib/use-async';

export default function Disputes() {
  const q = useAsync(() => rpc<DisputeRow[]>('staff_disputes'));
  return (
    <>
      <h1>Disputes</h1>
      <p className="muted">Read-only. The split follows the rules agreed at sign-up; changes happen through the payment provider once real payments are live.</p>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        <Table head={['Job', 'Opened by', 'Reason', 'Paid', 'Kept', 'Tradesperson', 'Beyond DIY', 'Refunded', 'When']}>
          {(q.data ?? []).map((d) => (
            <tr key={d.id}>
              <td>{d.job_code}</td><td>{d.opened_by ?? '—'}</td><td>{d.reason}</td><td>{pounds(d.service_paid_pence)}</td>
              <td>{pounds(d.kept_pence)}</td><td>{pounds(d.tradesperson_share_pence)}</td><td>{pounds(d.platform_share_pence)}</td>
              <td>{pounds(d.refunded_pence)}</td><td>{when(d.created_at)}</td>
            </tr>
          ))}
        </Table>
        {q.data?.length === 0 ? <p className="muted empty">No disputes.</p> : null}
      </LoadState>
    </>
  );
}
