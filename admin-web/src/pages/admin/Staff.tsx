import { useState } from 'react';

import { Alert, Badge, Button, Card, Field, LoadState, Select, Table } from '../../components/ui';
import { rpc, type Role, type StaffRow } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { friendly } from '../../lib/errors';
import { day } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

const ROLES: { value: Role; label: string }[] = [
  { value: 'support', label: 'Support (read-only)' },
  { value: 'admin', label: 'Admin (concerns, suspensions, verification, reviews)' },
  { value: 'super_admin', label: 'Super admin (everything, including prices and staff)' },
];

export default function Staff() {
  const { session } = useAuth();
  const q = useAsync(() => rpc<StaffRow[]>('staff_list'));
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('support');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'verified' | 'emergency'; text: string } | null>(null);
  const me = session?.user.id;

  async function act(key: string, fn: () => Promise<unknown>, ok: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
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

  return (
    <>
      <h1>Staff</h1>
      <p className="muted">Each person needs their own account. Removing someone stops their access at once.</p>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      <Card title="Add a staff member">
        <p className="small">First ask them to sign up in the Beyond DIY app as a <strong>Manager</strong> with their work email and confirm the code. Then add that email here. They’ll set up two-factor the first time they sign in to this dashboard.</p>
        <div className="two">
          <Field label="Their email" value={email} onChange={setEmail} type="email" inputMode="email" />
          <Select label="Role" value={role} onChange={setRole} options={ROLES} />
        </div>
        <Button busy={busy === 'add'} disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())}
          onClick={() => void act('add', () => rpc('staff_add', { p_email: email.trim(), p_role: role }).then(() => setEmail('')), `✓ ${email.trim()} added.`,
            role === 'super_admin' ? `Make ${email.trim()} a super admin? They will be able to change prices and add or remove staff.` : undefined)}>
          Add
        </Button>
      </Card>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        <Table head={['Name', 'Email', 'Role', 'Added', '']}>
          {(q.data ?? []).map((s) => (
            <tr key={s.profile_id}>
              <td>{s.full_name}{s.profile_id === me ? <> <Badge tone="navy">You</Badge></> : null}</td>
              <td>{s.email}</td>
              <td>
                {s.removed_at ? <Badge tone="grey">Removed {day(s.removed_at)}</Badge> : s.profile_id === me ? ROLES.find((r) => r.value === s.role)?.label.split(' (')[0] : (
                  <select aria-label={`Role for ${s.full_name}`} value={s.role} disabled={busy !== null}
                    onChange={(e) => {
                      const r = e.target.value as Role;
                      void act(`role-${s.profile_id}`, () => rpc('staff_change_role', { p_profile_id: s.profile_id, p_role: r }), `✓ ${s.full_name} is now ${r.replace('_', ' ')}.`,
                        `Change ${s.full_name} to ${r.replace('_', ' ')}?`);
                    }}>
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label.split(' (')[0]}</option>)}
                  </select>
                )}
              </td>
              <td>{day(s.added_at)}</td>
              <td>
                {!s.removed_at && s.profile_id !== me ? (
                  <Button kind="danger" busy={busy === `rm-${s.profile_id}`}
                    onClick={() => void act(`rm-${s.profile_id}`, () => rpc('staff_remove', { p_profile_id: s.profile_id }), `✓ ${s.full_name} removed.`, `Remove ${s.full_name}’s staff access now?`)}>
                    Remove
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      </LoadState>
    </>
  );
}
