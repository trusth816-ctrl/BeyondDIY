import { useState } from 'react';
import { useNavigate } from 'react-router';

import { Badge, LoadState, Select, Table } from '../components/ui';
import { rpc, type ConcernRow } from '../lib/api';
import { label, when } from '../lib/format';
import { useAsync } from '../lib/use-async';

type Filter = 'not_resolved' | 'open' | 'investigating' | 'resolved' | 'all';

export default function Concerns() {
  const [filter, setFilter] = useState<Filter>('not_resolved');
  const nav = useNavigate();
  const q = useAsync(() => rpc<ConcernRow[]>('staff_concerns', { p_status: filter === 'all' ? null : filter }), [filter]);
  return (
    <>
      <h1>Concerns</h1>
      <p className="muted">Urgent first. Paused means the tradesperson can’t get new jobs until this is closed.</p>
      <div style={{ maxWidth: 260 }}>
        <Select label="Show" value={filter} onChange={setFilter} options={[
          { value: 'not_resolved', label: 'Not resolved' }, { value: 'open', label: 'Open' }, { value: 'investigating', label: 'Being looked at' },
          { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'All' },
        ]} />
      </div>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        <Table head={['', 'Kind', 'About', 'Job', 'From', 'Status', 'With', 'Sent']}>
          {(q.data ?? []).map((c) => (
            <tr key={c.id} className="click" tabIndex={0} onClick={() => nav(`/concerns/${c.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/concerns/${c.id}`)}>
              <td>
                {c.priority === 'urgent' && c.status !== 'resolved' ? <Badge tone="emergency">Urgent</Badge> : null} {c.paused ? <Badge tone="attention">Paused</Badge> : null}
              </td>
              <td>{label(c.category)}</td>
              <td>{c.subject_name ?? '—'}</td>
              <td>{c.job_code ?? '—'}</td>
              <td>{c.reporter_name ?? '—'}</td>
              <td><Badge tone={c.status === 'resolved' ? 'verified' : 'attention'}>{label(c.status)}</Badge></td>
              <td>{c.assigned_name ?? '—'}</td>
              <td>{when(c.created_at)}</td>
            </tr>
          ))}
        </Table>
        {q.data?.length === 0 ? <p className="muted empty">Nothing here.</p> : null}
      </LoadState>
    </>
  );
}
