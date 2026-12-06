import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alert, Badge, Button, Card, Field, LoadState, ReasonButton, Select } from '../components/ui';
import { openPrivateFile, rpc, type ConcernDetail as Detail } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { label, when } from '../lib/format';
import { useAsync } from '../lib/use-async';

type Outcome = 'no_action' | 'warning' | 'suspended' | 'restored' | 'false_report';
const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: 'no_action', label: 'No action needed' },
  { value: 'warning', label: 'Warning given' },
  { value: 'suspended', label: 'Suspend the tradesperson (until a staff member lifts it)' },
  { value: 'restored', label: 'Checked and fine: restore' },
  { value: 'false_report', label: 'False report' },
];

export default function ConcernDetail() {
  const { id = '' } = useParams();
  const { staff } = useAuth();
  const canAct = isAdmin(staff);
  const q = useAsync(() => rpc<Detail>('staff_concern_detail', { p_id: id }), [id]);
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState<Outcome>('no_action');
  const [outcomeNote, setOutcomeNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'verified' | 'emergency'; text: string } | null>(null);

  async function act(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: 'verified', text: ok });
      q.reload();
    } catch (e) {
      setMsg({ tone: 'emergency', text: friendly(e) });
    } finally {
      setBusy(null);
    }
  }

  const c = q.data;
  return (
    <>
      <p><Link to="/concerns">← All concerns</Link></p>
      <LoadState loading={q.loading && !c} error={q.error} onRetry={q.reload}>
        {c ? (
          <>
            <h1>{label(c.category)}{c.job_code ? ` · ${c.job_code}` : ''}</h1>
            <div className="row">
              <Badge tone={c.status === 'resolved' ? 'verified' : 'attention'}>{label(c.status)}</Badge>
              {c.priority === 'urgent' ? <Badge tone="emergency">Urgent</Badge> : null}
              {c.active_pause_id ? <Badge tone="attention">Tradesperson paused</Badge> : null}
              {c.felt_unsafe ? <Badge tone="emergency">Felt unsafe</Badge> : null}
            </div>
            {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
            <div className="two">
              <div>
                <Card title="What happened">
                  <pre className="details">{c.details}</pre>
                  <dl className="kv">
                    <dt>From</dt><dd>{c.reporter_name ?? '—'}{c.reporter_false_reports > 0 ? ` (${c.reporter_false_reports} earlier false report${c.reporter_false_reports === 1 ? '' : 's'})` : ''}</dd>
                    <dt>About</dt><dd>{c.subject_business ?? '—'}{c.subject_worker ? ` · ${c.subject_worker}` : ''}</dd>
                    <dt>Sent</dt><dd>{when(c.created_at)}</dd>
                    <dt>Being handled by</dt><dd>{c.assigned_name ?? 'Nobody yet'}</dd>
                    {c.outcome ? (<><dt>Outcome</dt><dd>{label(c.outcome)}: {c.outcome_note}</dd></>) : null}
                  </dl>
                </Card>
                {c.files.length > 0 ? (
                  <Card title={`Photos (${c.files.length})`}>
                    <p className="small muted">Opening a photo is recorded with your reason.</p>
                    {c.files.map((f, i) => (
                      <div key={f} style={{ marginBottom: 6 }}>
                        <ReasonButton title={`Open photo ${i + 1}`} onConfirm={async (r) => { try { await openPrivateFile('concern-evidence', f, r); } catch (e) { throw new Error(friendly(e)); } }}>
                          Open photo {i + 1}
                        </ReasonButton>
                      </div>
                    ))}
                  </Card>
                ) : null}
                <Card title="Team notes">
                  {c.notes.length === 0 ? <p className="muted">No notes yet.</p> : null}
                  {c.notes.map((n, i) => (
                    <p key={i}><strong>{n.by ?? 'Staff'}</strong> <span className="muted small">{when(n.at)}</span><br />{n.body}</p>
                  ))}
                  {canAct && c.status !== 'resolved' ? (
                    <>
                      <Field label="Add a note (only staff see notes)" value={note} onChange={setNote} multiline maxLength={2000} />
                      <Button kind="secondary" busy={busy === 'note'} disabled={note.trim().length < 2}
                        onClick={() => void act('note', () => rpc('staff_add_concern_note', { p_id: c.id, p_body: note }).then(() => setNote('')), '✓ Note added.')}>
                        Add note
                      </Button>
                    </>
                  ) : null}
                </Card>
              </div>
              <div>
                {canAct && c.status !== 'resolved' ? (
                  <>
                    <Card title="Take it on">
                      <p className="small">Marks it as being looked at by you.</p>
                      <Button kind="secondary" busy={busy === 'assign'} onClick={() => void act('assign', () => rpc('staff_assign_concern', { p_id: c.id }), '✓ It’s yours.')}>
                        Assign to me
                      </Button>
                    </Card>
                    <Card title="Close this concern">
                      <Select label="Outcome" value={outcome} onChange={setOutcome} options={OUTCOMES.filter((o) => o.value !== 'suspended' || c.subject_business_id)} />
                      <Field label="Why (saved, not shown to the reporter)" value={outcomeNote} onChange={setOutcomeNote} multiline maxLength={2000} />
                      <p className="small muted">Any automatic pause from this report ends when you close it. “Suspend” replaces it with a staff suspension.</p>
                      <Button kind={outcome === 'suspended' ? 'danger' : 'primary'} busy={busy === 'resolve'} disabled={outcomeNote.trim().length < 5}
                        onClick={() => void act('resolve', () => rpc('staff_resolve_concern', { p_id: c.id, p_outcome: outcome, p_note: outcomeNote }), '✓ Concern closed.')}>
                        Close concern
                      </Button>
                    </Card>
                  </>
                ) : !canAct ? (
                  <Card><p className="muted">Support is read-only. Ask an admin to act on this.</p></Card>
                ) : null}
                {c.job_id ? <Card title="Job"><Link to={`/lookup?job=${c.job_id}`}>Open job {c.job_code}</Link></Card> : null}
              </div>
            </div>
          </>
        ) : null}
      </LoadState>
    </>
  );
}
