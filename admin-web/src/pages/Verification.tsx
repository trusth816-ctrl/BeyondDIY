import { useState } from 'react';

import { Alert, Badge, Button, Card, Field, LoadState, ReasonButton, Table } from '../components/ui';
import { openPrivateFile, rpc, type ExpiringCredential, type PendingVerification } from '../lib/api';
import { checkFor } from '../lib/checks';
import { isAdmin, useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { day, label, when } from '../lib/format';
import { useAsync } from '../lib/use-async';

function Review({ v, onDone }: { v: PendingVerification; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(approve: boolean) {
    if (v.step === 'right_to_work' && approve && followUp && !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) return setError('Use the date picker for the follow-up date.');
    setBusy(approve ? 'yes' : 'no');
    setError(null);
    try {
      await rpc('staff_review_verification', {
        p_profile: v.profile_id, p_step: v.step, p_approve: approve, p_note: note.trim() || null,
        p_rtw_follow_up: v.step === 'right_to_work' && approve && followUp ? followUp : null,
      });
      onDone();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title={<>{v.full_name} · {label(v.step)}</>} actions={<Badge tone="grey">{label(v.account_type)}</Badge>}>
      <p className="small muted">Sent {when(v.submitted_at)}</p>
      {v.details ? (
        <dl className="kv">
          {Object.entries(v.details).map(([k, val]) => (
            <div key={k} style={{ display: 'contents' }}><dt>{label(k)}</dt><dd>{typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val)}</dd></div>
          ))}
        </dl>
      ) : null}
      {(() => {
        const c = checkFor(v.step, v.details ?? {});
        return c ? (
          <p className="small" style={{ background: 'var(--teal-tint)', padding: '6px 8px', borderRadius: 8 }}>
            <strong>Check with: </strong>{c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.label} ↗</a> : c.label}. {c.how}
          </p>
        ) : null;
      })()}
      {(v.files ?? []).map((f, i) => (
        <div key={f} className="row" style={{ marginTop: 6 }}>
          <ReasonButton title={`Open document ${i + 1}`} onConfirm={async (r) => { try { await openPrivateFile('verification-evidence', f, r); } catch (e) { throw new Error(friendly(e)); } }}>
            Open document {i + 1}
          </ReasonButton>
          <ReasonButton kind="ghost" title={`Download document ${i + 1}`} onConfirm={async (r) => { try { await openPrivateFile('verification-evidence', f, r, { download: true }); } catch (e) { throw new Error(friendly(e)); } }}>
            Download
          </ReasonButton>
        </div>
      ))}
      <Field label="Note (required to reject: tell them what to fix)" value={note} onChange={setNote} multiline maxLength={500} />
      {v.step === 'right_to_work' ? (
        <Field label="Follow-up check date (only for time-limited permission)" type="date" value={followUp} onChange={setFollowUp}
          hint="Leave blank for British or Irish citizens and settled status. (confirm the follow-up rules with your adviser)" />
      ) : null}
      {error ? <Alert>{error}</Alert> : null}
      <div className="row">
        <Button busy={busy === 'yes'} disabled={busy !== null} onClick={() => void decide(true)}>Approve</Button>
        <Button kind="danger" busy={busy === 'no'} disabled={busy !== null || note.trim().length < 5} onClick={() => void decide(false)}>Reject</Button>
      </div>
    </Card>
  );
}

export default function Verification() {
  const { staff } = useAuth();
  const pending = useAsync(() => rpc<PendingVerification[]>('staff_pending_verifications'));
  const expiring = useAsync(() => rpc<ExpiringCredential[]>('staff_expiring_credentials', { p_days: 30 }));
  const [done, setDone] = useState<string | null>(null);
  const admin = isAdmin(staff);

  return (
    <>
      <h1>Verification</h1>
      <p className="muted">Oldest first. Opening a document is recorded with your reason. To see someone’s approved documents later, find them in Look up.</p>
      {done ? <Alert tone="verified">{done}</Alert> : null}
      <LoadState loading={pending.loading && !pending.data} error={pending.error} onRetry={pending.reload}>
        {pending.data?.length === 0 ? <Alert tone="verified">Nothing waiting.</Alert> : null}
        {admin ? (
          (pending.data ?? []).map((v) => (
            <Review key={`${v.profile_id}-${v.step}`} v={v} onDone={() => { setDone(`✓ ${v.full_name}: ${label(v.step)} done.`); pending.reload(); }} />
          ))
        ) : (
          <Table head={['Who', 'Type', 'Step', 'Sent']}>
            {(pending.data ?? []).map((v) => (
              <tr key={`${v.profile_id}-${v.step}`}><td>{v.full_name}</td><td>{label(v.account_type)}</td><td>{label(v.step)}</td><td>{when(v.submitted_at)}</td></tr>
            ))}
          </Table>
        )}
      </LoadState>
      <h2 style={{ marginTop: 28 }}>Insurance and Gas Safe expiring</h2>
      <p className="muted small">Expired in the last 30 days or expiring in the next 30.</p>
      <LoadState loading={expiring.loading && !expiring.data} error={expiring.error} onRetry={expiring.reload}>
        <Table head={['Business', 'What', 'Reference', 'Expires']}>
          {(expiring.data ?? []).map((c) => {
            const past = new Date(c.expires_on) < new Date(new Date().toDateString());
            return (
              <tr key={`${c.business_id}-${c.kind}-${c.reference}`}>
                <td>{c.trading_name}</td><td>{label(c.kind)}</td><td>{c.reference}</td>
                <td><Badge tone={past ? 'emergency' : 'attention'}>{past ? 'Expired ' : ''}{day(c.expires_on)}</Badge></td>
              </tr>
            );
          })}
        </Table>
        {expiring.data?.length === 0 ? <p className="muted empty">None.</p> : null}
      </LoadState>
    </>
  );
}
