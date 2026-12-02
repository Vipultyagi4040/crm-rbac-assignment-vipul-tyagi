import { FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { DEMO_ORGS, DEMO_PASSWORD } from '../lib/demoAccounts';

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [workspace, setWorkspace] = useState('acme');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!auth.loading && auth.me) return <Navigate to="/leads" replace />;

  async function signIn(ws: string, em: string, pw: string) {
    setBusy(true);
    setError('');
    try {
      await auth.login(ws, em, pw);
      navigate('/leads');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server. Is the API running?');
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    signIn(workspace, email, password);
  }

  return (
    <div className="login">
      <section className="login-aside">
        <div className="brand" style={{ padding: 0 }}>
          <div className="brand-mark">L</div>
          <div><strong>Leadline</strong><small>CRM</small></div>
        </div>
        <div>
          <h1>Roles & permissions that each organisation designs for itself.</h1>
          <p style={{ marginTop: 10 }}>
            Two independent demo workspaces are seeded below. Click any account to sign in as that person and see how
            the same app behaves under a different permission template.
          </p>
        </div>

        {DEMO_ORGS.map((org) => (
          <div className="demo-org" key={org.slug}>
            <h3>{org.name} <code>workspace: {org.slug}</code></h3>
            <div className="demo-accounts">
              {org.accounts.map((a) => (
                <button
                  key={a.email}
                  className="demo-account"
                  disabled={busy}
                  onClick={() => {
                    setWorkspace(org.slug);
                    setEmail(a.email);
                    setPassword(DEMO_PASSWORD);
                    signIn(org.slug, a.email, DEMO_PASSWORD);
                  }}
                >
                  <strong>{a.name}</strong>
                  <span>{a.role}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="small" style={{ color: '#8a94a6' }}>All demo accounts use the password <code>{DEMO_PASSWORD}</code></p>
      </section>

      <section className="login-main">
        <form className="login-form" onSubmit={onSubmit}>
          <div>
            <h2>Sign in</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>Use your organisation's workspace ID.</p>
          </div>
          {error && <div className="form-error">{error}</div>}
          <label className="field">
            <span>Workspace</span>
            <input className="input" value={workspace} onChange={(e) => setWorkspace(e.target.value)} placeholder="e.g. acme" required />
          </label>
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="username" />
          </label>
          <label className="field">
            <span>Password</span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </label>
          <button className="btn primary" type="submit" disabled={busy} style={{ justifyContent: 'center', height: 38 }}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </div>
  );
}
