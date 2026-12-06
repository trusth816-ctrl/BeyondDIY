import { useEffect, useState, type FormEvent } from 'react';

import { Alert, Button, Field, Loading } from '../components/ui';
import { useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { supabase } from '../lib/supabase';

/**
 * Supabase sends the QR code as raw SVG text after "data:image/svg+xml;utf-8,". Browsers can refuse
 * unencoded text there, so it is re-encoded. Anything that isn't an SVG data link is ignored.
 */
function safeQr(qr: string): string {
  let svg = qr;
  // Strip one or more data-link prefixes (the library adds one; older versions may add another).
  for (let i = 0; i < 3; i++) {
    const m = /^data:image\/svg\+xml;(?:utf-8|charset=utf-8),(.*)$/s.exec(svg);
    if (!m?.[1]) break;
    svg = /^%3c/i.test(m[1]) ? decodeURIComponent(m[1]) : m[1];
  }
  if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(svg)) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Two-factor: set up an authenticator app the first time, then enter its 6-digit code at every sign-in. */
export default function Mfa() {
  const { stage, factorId, refresh, signOut, staff } = useAuth();
  const [enrol, setEnrol] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stage !== 'mfa_enrol' || enrol) return;
    let cancelled = false;
    (async () => {
      // Remove any half-finished set-up from an earlier attempt, then start a new one.
      const list = await supabase.auth.mfa.listFactors();
      for (const f of list.data?.all ?? []) {
        if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Beyond DIY ${Date.now()}` });
      if (cancelled) return;
      if (err || !data) return setError(friendly(err, 'Two-factor set-up couldn’t start. Check that TOTP is enabled in Supabase (Authentication → Multi-Factor).'));
      setEnrol({ id: data.id, qr: safeQr(data.totp.qr_code), secret: data.totp.secret });
    })().catch((e: unknown) => setError(friendly(e)));
    return () => {
      cancelled = true;
    };
  }, [stage, enrol]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = stage === 'mfa_enrol' ? enrol?.id : factorId;
    if (!id) return;
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from your app.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
    setBusy(false);
    if (err) return setError(friendly(err, 'That code didn’t work. Try the newest code from your app.'));
    await refresh();
  }

  return (
    <main className="login">
      <h1>Two-factor sign-in</h1>
      <p className="muted">Signed in as {staff?.full_name ?? 'staff'}. One more step.</p>
      {stage === 'mfa_enrol' ? (
        <div className="card">
          <p><strong>Set up your authenticator app (once)</strong></p>
          <p className="small">Open Google Authenticator, Microsoft Authenticator or 1Password, add an account, and scan this code.</p>
          {enrol ? (
            <>
              {enrol.qr ? <div className="qr"><img src={enrol.qr} alt="QR code to add Beyond DIY to your authenticator app" /></div> : null}
              <p className="small">Can’t scan? Type this key instead: <code className="secret">{enrol.secret}</code></p>
            </>
          ) : error ? null : (
            <Loading />
          )}
        </div>
      ) : (
        <p>Open your authenticator app and enter the 6-digit code for Beyond DIY.</p>
      )}
      <form onSubmit={(e) => void submit(e)} className="card">
        <Field label="6-digit code" value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" />
        {error ? <Alert>{error}</Alert> : null}
        <div className="row">
          <Button type="submit" busy={busy}>Confirm</Button>
          <Button kind="ghost" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </form>
    </main>
  );
}
