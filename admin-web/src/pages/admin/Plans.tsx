import { Link, useNavigate } from 'react-router';

import { Badge, Button, LoadState, Table } from '../../components/ui';
import { rpc, type AdminPlan, type PlanOverview } from '../../lib/api';
import { pct, pounds } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

export function priceText(p: AdminPlan): string {
  if (p.audience === 'agency') return p.per_property_pence != null ? `${pounds(p.per_property_pence)}/property, min ${pounds(p.min_monthly_pence)}` : pounds(p.monthly_pence);
  if (p.is_bespoke) return 'Bespoke';
  return p.monthly_pence ? `${pounds(p.monthly_pence)}/month` : 'Free';
}

export default function Plans() {
  const nav = useNavigate();
  const q = useAsync(() => rpc<AdminPlan[]>('admin_plans'));
  const o = useAsync(async () => (await rpc<PlanOverview[]>('admin_overview'))[0] ?? null);
  return (
    <>
      <div className="card-head"><h1>Plans</h1><Link to="/admin/plans/new"><Button>New plan</Button></Link></div>
      <p className="muted">Price changes apply to new sign-ups. People already subscribed keep the price they signed up at.</p>
      {o.data ? (
        <div className="grid">
          <div className="tile"><b>{o.data.organisations}</b>Landlord and homeowner accounts</div>
          <div className="tile"><b>{o.data.paying}</b>Paying</div>
          <div className="tile"><b>{o.data.on_offer}</b>On a free offer</div>
          <div className="tile"><b>{o.data.agencies}</b>Agencies</div>
          <div className="tile"><b>{pounds(o.data.monthly_revenue_pence)}</b>Rough monthly income (before extras)</div>
        </div>
      ) : null}
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        <Table head={['Plan', 'For', 'Price', 'Properties', 'Managers', 'Commission', 'Subscribers', '']}>
          {(q.data ?? []).map((p) => (
            <tr key={p.code} className="click" tabIndex={0} onClick={() => nav(`/admin/plans/${p.code}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/admin/plans/${p.code}`)}>
              <td><strong>{p.name}</strong><br /><span className="small muted">{p.code}</span></td>
              <td>{p.audience}</td>
              <td>{priceText(p)}</td>
              <td>{p.property_max ?? 'No limit'}{p.extra_property_pence ? ` (+${pounds(p.extra_property_pence)} each extra)` : ''}</td>
              <td>{p.manager_limit ?? 'Unlimited'}</td>
              <td>{pct(p.commission_bps)}</td>
              <td>{p.subscribers}</td>
              <td>{p.is_active ? <Badge tone="verified">On sale</Badge> : <Badge tone="grey">Off</Badge>}</td>
            </tr>
          ))}
        </Table>
      </LoadState>
    </>
  );
}
