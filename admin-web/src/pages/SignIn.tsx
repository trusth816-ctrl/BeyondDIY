import { useState, type FormEvent } from 'react';

import { Alert, Button, Field } from '../components/ui';
import { useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { configured, supabase } from '../lib/supabase';

export default function SignIn() {
  const { notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) || password.length < 1) return setError('Enter your email and password.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (err) setError(friendly(err, 'Email or password is wrong.'));
  }

  return (
    <main className="login">
      <h1>Beyond DIY Staff</h1>
      <p className="muted">For the Beyond DIY team only. Every action is recorded.</p>
      {!configured ? <Alert>This dashboard isn’t set up yet: the .env file is missing or uses the wrong key.</Alert> : null}
      {notice ? <Alert tone="attention">{notice}</Alert> : null}
      <form onSubmit={(e) => void submit(e)} className="card">
        <Field label="Work email" value={email} onChange={setEmail} type="email" autoComplete="username" inputMode="email" />
        <Field label="Password" value={password} onChange={setPassword} type="password" autoComplete="current-password" />
        {error ? <Alert>{error}</Alert> : null}
        <Button type="submit" busy={busy} disabled={!configured}>Sign in</Button>
      </form>
      <p className="small muted">Next you’ll confirm with a code from your authenticator app.</p>
    </main>
  );
}
