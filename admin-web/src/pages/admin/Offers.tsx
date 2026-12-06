import { Link, useNavigate } from 'react-router';

import { Badge, Button, LoadState, Table } from '../../components/ui';
import { rpc, type AdminOffer } from '../../lib/api';
import { day } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

export default function Offers() {
  const nav = useNavigate();
  const q = useAsync(() => rpc<AdminOffer[]>('admin_promotions'));
  return (
    <>
      <div className="card-head"><h1>Offers</h1><Link to="/admin/offers/new"><Button>New offer</Button></Link></div>
      <p className="muted">Codes people enter to get free months on a plan.</p>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        <Table head={['Code', 'Name', 'Plan', 'Free months', 'Used', 'Ends', '']}>
          {(q.data ?? []).map((o) => {
            const over = (o.ends_at && new Date(o.ends_at) < new Date()) || (o.places != null && o.used >= o.places);
            return (
              <tr key={o.id} className="click" tabIndex={0} onClick={() => nav(`/admin/offers/${o.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/admin/offers/${o.id}`)}>
                <td><strong>{o.code}</strong></td><td>{o.name}</td><td>{o.plan_code}</td><td>{o.free_months}</td>
                <td>{o.used}{o.places != null ? ` / ${o.places}` : ''}</td><td>{o.ends_at ? day(o.ends_at) : 'No end'}</td>
                <td>{!o.is_active ? <Badge tone="grey">Off</Badge> : over ? <Badge tone="attention">Finished</Badge> : <Badge tone="verified">Live</Badge>}</td>
              </tr>
            );
          })}
        </Table>
        {q.data?.length === 0 ? <p className="muted empty">No offers yet.</p> : null}
      </LoadState>
    </>
  );
}
