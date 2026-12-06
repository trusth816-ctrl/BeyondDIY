import { useState } from 'react';

import { openPrivateFile, rpc, type DocStep, type PersonDocuments } from '../lib/api';
import { checkFor, credentialCheck, type CheckLink } from '../lib/checks';
import { friendly } from '../lib/errors';
import { day, label, pounds, when } from '../lib/format';
import { Alert, Badge, Button, Card, ReasonButton } from './ui';

const STATUS: Record<string, { text: string; tone: 'verified' | 'attention' | 'emergency' | 'grey' }> = {
  verified: { text: 'Approved', tone: 'verified' }, in_review: { text: 'Waiting', tone: 'attention' },
  rejected: { text: 'Rejected', tone: 'emergency' }, expired: { text: 'Expired', tone: 'emergency' },
  pending: { text: 'Waiting', tone: 'attention' }, suspended: { text: 'Suspended', tone: 'emergency' },
};

/** Shows a stored detail in plain words. Nothing is hidden: staff need the full values to check with official bodies. */
function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (key.endsWith('_pence') && typeof v === 'number') return pounds(v);
  if (Array.isArray(v)) return v.map((x) => label(String(x))).join(', ') || '—';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return day(v);
  if (typeof v === 'object') return JSON.stringify(v);
  const text = String(v);
  // Codes like "gas_safe" or "sole_trader" read better as words; numbers, share codes and names stay exact.
  return /^[a-z]+(_[a-z]+)+$/.test(text) ? label(text) : text;
}

function Check({ c }: { c: CheckLink }) {
  return (
    <p className="small" style={{ background: 'var(--teal-tint)', padding: '6px 8px', borderRadius: 8 }}>
      <strong>Check with: </strong>
      {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.label} ↗</a> : c.label}. {c.how}
    </p>
  );
}

function FileButtons({ path, reason, onError }: { path: string; reason: string; onError: (m: string) => void }) {
  const [busy, setBusy] = useState<'open' | 'save' | null>(null);
  async function go(download: boolean) {
    setBusy(download ? 'save' : 'open');
    try {
      await openPrivateFile('verification-evidence', path, reason, { download });
    } catch (e) {
      onError(friendly(e, 'The file couldn’t be opened.'));
    } finally {
      setBusy(null);
    }
  }
  const name = path.split('/').pop() ?? path;
  return (
    <div className="row" style={{ margin: '4px 0' }}>
      <span className="small muted" style={{ minWidth: 140 }}>{name}</span>
      <Button kind="secondary" busy={busy === 'open'} onClick={() => void go(false)}>Open</Button>
      <Button kind="ghost" busy={busy === 'save'} onClick={() => void go(true)}>Download</Button>
    </div>
  );
}

function Step({ s, reason, onError }: { s: DocStep; reason: string; onError: (m: string) => void }) {
  const st = STATUS[s.status] ?? { text: s.status, tone: 'grey' as const };
  const check = checkFor(s.step, s.details);
  const entries = Object.entries(s.details).filter(([k]) => !['version'].includes(k));
  return (
    <div style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
      <div className="row"><strong>{label(s.step)}</strong> <Badge tone={st.tone}>{st.text}</Badge>
        <span className="small muted">Sent {when(s.submitted_at)}{s.reviewed_at ? ` · reviewed ${when(s.reviewed_at)}` : ''}</span></div>
      {entries.length ? (
        <dl className="kv" style={{ marginTop: 6 }}>
          {entries.map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}><dt>{label(k)}</dt><dd>{show(k, v)}</dd></div>
          ))}
        </dl>
      ) : null}
      {s.review_note ? <p className="small muted">Note: {s.review_note}</p> : null}
      {check ? <Check c={check} /> : null}
      {s.files.map((f) => <FileButtons key={f} path={f} reason={reason} onError={onError} />)}
    </div>
  );
}

/**
 * Every verification document for a person, at any time (Part 12e). Admin and super admin only.
 * One reason covers looking at the list and opening its files; each file opened is also logged.
 */
export function Documents({ profileId, name }: { profileId: string; name: string }) {
  const [docs, setDocs] = useState<PersonDocuments | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState<{ id: string; name: string } | null>(null);

  if (!docs) {
    return (
      <Card title={`Documents: ${name}`}>
        <p className="small">ID, right to work, insurance, trade registrations and business details, including approved ones. Your reason is saved and covers the files you open.</p>
        <ReasonButton kind="primary" title="Show documents" onConfirm={async (r) => {
          try { setDocs(await rpc<PersonDocuments>('staff_person_documents', { p_profile_id: profileId, p_reason: r })); setReason(r); }
          catch (e) { throw new Error(friendly(e)); }
        }}>Show documents</ReasonButton>
      </Card>
    );
  }

  return (
    <>
      <Card title={`Documents: ${docs.full_name}`} actions={<Badge tone="grey">{label(docs.account_type)}</Badge>}>
        {error ? <Alert>{error}</Alert> : null}
        {docs.steps.length === 0 ? <p className="muted">Nothing uploaded yet.</p> : null}
        {docs.steps.map((s) => <Step key={s.step} s={s} reason={reason} onError={setError} />)}
        {docs.business ? (
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <strong>Business: {docs.business.trading_name}</strong> <Badge tone={STATUS[docs.business.status]?.tone ?? 'grey'}>{STATUS[docs.business.status]?.text ?? label(docs.business.status)}</Badge>
            {docs.business.companies_house_number ? <Check c={checkFor('business', { company_number: docs.business.companies_house_number })!} /> : null}
            {docs.business.vat_number ? (
              <p className="small">VAT {docs.business.vat_number}: <a href="https://www.tax.service.gov.uk/check-vat-number/enter-vat-details" target="_blank" rel="noopener noreferrer">check on GOV.UK ↗</a></p>
            ) : null}
            {docs.credentials.map((c) => {
              const ck = credentialCheck(c.kind);
              return (
                <div key={c.kind} style={{ padding: '6px 0' }}>
                  <div className="row"><span>{label(c.kind)}: <strong>{c.reference}</strong></span>
                    <Badge tone={STATUS[c.status]?.tone ?? 'grey'}>{STATUS[c.status]?.text ?? label(c.status)}</Badge>
                    {c.expires_on ? <span className="small muted">Expires {day(c.expires_on)}</span> : null}</div>
                  {ck ? <Check c={ck} /> : null}
                  {c.file ? <FileButtons path={c.file} reason={reason} onError={setError} /> : null}
                </div>
              );
            })}
          </div>
        ) : null}
        {docs.employer ? <p className="small">Works for <strong>{docs.employer.trading_name}</strong>.</p> : null}
        {docs.team.length ? (
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <strong>Team</strong>
            {docs.team.map((t) => (
              <p key={t.profile_id} className="row">{t.name} <Badge tone={t.status === 'active' ? 'verified' : 'grey'}>{label(t.status)}</Badge>
                <button className="link" onClick={() => setMember({ id: t.profile_id, name: t.name })}>Their documents</button></p>
            ))}
          </div>
        ) : null}
      </Card>
      {member ? <Documents key={member.id} profileId={member.id} name={member.name} /> : null}
    </>
  );
}
