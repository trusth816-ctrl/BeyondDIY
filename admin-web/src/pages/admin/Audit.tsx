import { useState } from 'react';

import { Button, Card, LoadState, Select, Table } from '../../components/ui';
import { rpc, type AccessRow, type AuditRow } from '../../lib/api';
import { downloadCsv, label, when } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

const TABLES = ['', 'concerns', 'account_suspensions', 'verification_steps', 'reviews', 'staff_members', 'plans', 'plan_prices', 'promotions',
  'app_settings', 'billing_discounts', 'jobs', 'issues', 'profiles', 'trade_businesses', 'manager_links'];
const PAGE = 100;

export default function Audit() {
  const [table, setTable] = useState('');
  const [page, setPage] = useState(0);
  const audit = useAsync(() => rpc<AuditRow[]>('staff_audit_log', { p_table: table || null, p_limit: PAGE, p_offset: page * PAGE }), [table, page]);
  const access = useAsync(() => rpc<AccessRow[]>('staff_access_log', { p_limit: 200 }));

  return (
    <>
      <h1>Audit log</h1>
      <p className="muted">Every change to important records, newest first. Nobody can edit or delete these entries.</p>
      <Card title="Changes" actions={
        <Button kind="secondary" disabled={!audit.data?.length} onClick={() => downloadCsv(`beyond-diy-audit-${new Date().toISOString().slice(0, 10)}.csv`, [
          ['When', 'Who', 'Action', 'Table', 'Row', 'Changed'],
          ...(audit.data ?? []).map((a) => [a.happened_at, a.actor, a.action, a.table_name, a.row_id, a.changed.join(' ')]),
        ])}>Download this page (CSV)</Button>
      }>
        <div style={{ maxWidth: 280 }}>
          <Select label="Table" value={table} onChange={(v) => { setTable(v); setPage(0); }} options={TABLES.map((t) => ({ value: t, label: t ? label(t) : 'All' }))} />
        </div>
        <LoadState loading={audit.loading && !audit.data} error={audit.error} onRetry={audit.reload}>
          <Table head={['When', 'Who', 'Action', 'Table', 'Changed']}>
            {(audit.data ?? []).map((a, i) => (
              <tr key={`${a.happened_at}-${i}`}><td>{when(a.happened_at)}</td><td>{a.actor}</td><td>{a.action}</td><td>{label(a.table_name)}</td><td className="small">{a.changed.join(', ') || '—'}</td></tr>
            ))}
          </Table>
          <div className="row" style={{ marginTop: 8 }}>
            <Button kind="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← Newer</Button>
            <span className="small muted">Page {page + 1}</span>
            <Button kind="ghost" disabled={(audit.data?.length ?? 0) < PAGE} onClick={() => setPage((p) => p + 1)}>Older →</Button>
          </div>
        </LoadState>
      </Card>
      <Card title="Who opened private details or files" actions={
        <Button kind="secondary" disabled={!access.data?.length} onClick={() => downloadCsv(`beyond-diy-access-${new Date().toISOString().slice(0, 10)}.csv`, [
          ['When', 'Staff', 'Kind', 'Item', 'Reason'], ...(access.data ?? []).map((a) => [a.happened_at, a.staff, a.kind, a.item, a.reason]),
        ])}>Download (CSV)</Button>
      }>
        <LoadState loading={access.loading && !access.data} error={access.error} onRetry={access.reload}>
          <Table head={['When', 'Staff', 'What', 'Reason']}>
            {(access.data ?? []).map((a, i) => (
              <tr key={`${a.happened_at}-${i}`}><td>{when(a.happened_at)}</td><td>{a.staff ?? '—'}</td><td>{label(a.kind)}: <span className="small">{a.item}</span></td><td>{a.reason}</td></tr>
            ))}
          </Table>
          {access.data?.length === 0 ? <p className="muted empty">Nothing opened yet.</p> : null}
        </LoadState>
      </Card>
    </>
  );
}
