import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';

import { Documents } from '../components/documents';
import { Alert, Badge, Button, Card, Field, ReasonButton } from '../components/ui';
import { rpc, type SearchRow } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { day, label, when } from '../lib/format';

type Person = {
  id: string; full_name: string; email: string; phone: string | null; account_type: string; joined: string; verification: string | null;
  business: { id: string; trading_name: string; status: string } | null; blocked: boolean; concerns_about: number; concerns_made: number; false_reports: number;
};
type Job = {
  id: string; job_code: string; status: string; trade: string | null; emergency: boolean; category: string | null; postcode: string;
  business: string | null; business_id: string | null; created_at: string; accepted_at: string | null; arrived_at: string | null;
  closed_at: string | null; safety_flag: boolean; concerns: number; disputed: boolean;
};

/** Suspend form: until a date, or until lifted. */
function Suspend({ who, profileId, businessId, onDone }: { who: string; profileId?: string; businessId?: string; onDone: (m: string) => void }) {
  const [until, setUntil] = useState('');
  return (
    <div>
      <Field label="Until (blank = until a staff member lifts it)" type="date" value={until} onChange={setUntil} />
      <ReasonButton kind="danger" title={`Suspend ${who}`} hint="They can still sign in and see their history, but can’t take or create new work."
        onConfirm={async (reason) => {
          try {
            await rpc('staff_suspend', {
              p_profile_id: profileId ?? null, p_business_id: businessId ?? null, p_reason: reason,
              p_ends_at: until ? new Date(`${until}T23:59:00`).toISOString() : null,
            });
            onDone(`✓ ${who} suspended.`);
          } catch (e) { throw new Error(friendly(e)); }
        }}>
        Suspend {who}
      </ReasonButton>
    </div>
  );
}

export default function Lookup() {
  const { staff } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SearchRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [person, setPerson] = useState<Person | null>(null);
  const [personPick, setPersonPick] = useState<SearchRow | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [business, setBusiness] = useState<SearchRow | null>(null);

  const jobId = params.get('job');
  useEffect(() => {
    if (!jobId) return;
    setJob(null);
    rpc<Job>('staff_job_detail', { p_job_id: jobId }).then(setJob).catch((e: unknown) => setError(friendly(e)));
  }, [jobId]);

  async function search(e: FormEvent) {
    e.preventDefault();
    if (q.trim().length < 3) return setError('Type at least 3 characters.');
    setBusy(true);
    setError(null);
    try {
      setRows(await rpc<SearchRow[]>('staff_search', { p_query: q.trim() }));
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  function pick(r: SearchRow) {
    setMsg(null);
    setPerson(null);
    setPersonPick(null);
    setBusiness(null);
    if (r.kind === 'job') setParams({ job: r.id });
    else if (r.kind === 'person') { setParams({}); setJob(null); setPersonPick(r); }
    else if (r.kind === 'business') { setParams({}); setJob(null); setBusiness(r); }
  }

  const admin = isAdmin(staff);
  return (
    <>
      <h1>Look up</h1>
      <p className="muted">Search by name, email, business, job code (BD-…) or postcode. Results show names only; opening someone’s details is recorded with your reason.</p>
      <form onSubmit={(e) => void search(e)} className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 220 }}><Field label="Search" value={q} onChange={setQ} maxLength={100} /></div>
        <Button type="submit" busy={busy}>Search</Button>
      </form>
      {error ? <Alert>{error}</Alert> : null}
      {msg ? <Alert tone="verified">{msg}</Alert> : null}
      <div className="two">
        <div>
          {rows ? (
            <Card title={`${rows.length} result${rows.length === 1 ? '' : 's'}`}>
              {rows.length === 0 ? <p className="muted">Nothing found.</p> : null}
              {rows.map((r) => (
                <p key={`${r.kind}-${r.id}`}>
                  <Badge tone="grey">{label(r.kind)}</Badge>{' '}
                  {r.kind === 'property' ? <span>{r.title} · {r.subtitle}</span> : <button className="link" onClick={() => pick(r)}>{r.title}</button>}
                  {r.kind !== 'property' && r.subtitle ? <span className="small muted"> · {label(r.subtitle)}</span> : null}
                </p>
              ))}
            </Card>
          ) : null}
        </div>
        <div>
          {personPick && !person ? (
            <Card title={personPick.title}>
              <p className="small">Contact details are private. Say why you need them.</p>
              <ReasonButton kind="primary" title="View details" onConfirm={async (reason) => {
                try { setPerson(await rpc<Person>('staff_person_detail', { p_profile_id: personPick.id, p_reason: reason })); } catch (e) { throw new Error(friendly(e)); }
              }}>View details</ReasonButton>
            </Card>
          ) : null}
          {person ? (
            <Card title={person.full_name} actions={person.blocked ? <Badge tone="emergency">Suspended</Badge> : <Badge tone="verified">Active</Badge>}>
              <dl className="kv">
                <dt>Type</dt><dd>{label(person.account_type)}</dd>
                <dt>Email</dt><dd>{person.email}</dd>
                <dt>Phone</dt><dd>{person.phone ?? '—'}</dd>
                <dt>Joined</dt><dd>{day(person.joined)}</dd>
                <dt>Verification</dt><dd>{label(person.verification)}</dd>
                {person.business ? (<><dt>Business</dt><dd>{person.business.trading_name} ({label(person.business.status)})</dd></>) : null}
                <dt>Concerns about them</dt><dd>{person.concerns_about}</dd>
                <dt>Concerns they sent</dt><dd>{person.concerns_made}{person.false_reports ? ` (${person.false_reports} false)` : ''}</dd>
              </dl>
              {admin && !person.blocked ? (
                <>
                  <hr />
                  <Suspend who={person.full_name} profileId={person.id} onDone={(m) => { setMsg(m); setPerson({ ...person, blocked: true }); }} />
                  {person.business ? <Suspend who={person.business.trading_name} businessId={person.business.id} onDone={setMsg} /> : null}
                </>
              ) : null}
              {person.blocked ? <p className="small muted">To lift, go to Suspensions.</p> : null}
            </Card>
          ) : null}
          {person && admin ? <Documents key={person.id} profileId={person.id} name={person.full_name} /> : null}
          {business ? (
            <Card title={business.title}>
              <p className="small muted">Trade business. To see the owner’s details, search for their name.</p>
              {admin ? <Suspend who={business.title} businessId={business.id} onDone={(m) => { setMsg(m); setBusiness(null); }} /> : null}
            </Card>
          ) : null}
          {job ? (
            <Card title={`Job ${job.job_code}`} actions={<>{job.emergency ? <Badge tone="emergency">Emergency</Badge> : null} <Badge>{label(job.status)}</Badge></>}>
              {job.safety_flag ? <Alert tone="attention">A safety concern is open on this job.</Alert> : null}
              <dl className="kv">
                <dt>Problem</dt><dd>{label(job.category)} · {label(job.trade)}</dd>
                <dt>Postcode</dt><dd>{job.postcode}</dd>
                <dt>Tradesperson</dt><dd>{job.business ?? 'Not assigned yet'}</dd>
                <dt>Created</dt><dd>{when(job.created_at)}</dd>
                <dt>Accepted</dt><dd>{when(job.accepted_at)}</dd>
                <dt>Arrived</dt><dd>{when(job.arrived_at)}</dd>
                <dt>Closed</dt><dd>{when(job.closed_at)}</dd>
                <dt>Concerns</dt><dd>{job.concerns}</dd>
                <dt>Disputed</dt><dd>{job.disputed ? 'Yes' : 'No'}</dd>
              </dl>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
