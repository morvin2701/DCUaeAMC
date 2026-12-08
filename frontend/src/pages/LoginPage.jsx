// Sign-in screen. Default login after `npm run db:apply`: admin / admin123 (change it in Settings).
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button, Field } from '../components/ui/index.jsx';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(username.trim(), password); navigate('/'); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="flex items-center gap-12 mb-16">
          <div className="avatar" style={{ width: 44, height: 44, fontSize: 16, background: 'var(--primary)', color: '#fff' }}>DC</div>
          <div><h1 style={{ fontSize: 20 }}>DcAMC</h1><p className="text-muted small">DataCare AMC Manager</p></div>
        </div>
        <Field label="Username"><input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" required /></Field>
        <div className="mt-16">
          <Field label="Password" error={error}><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
        </div>
        <div className="mt-24"><Button type="submit" className="btn-block" icon={LogIn} loading={busy}>Sign in</Button></div>
      </form>
    </div>
  );
}
