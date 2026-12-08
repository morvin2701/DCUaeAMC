// Settings: change your password, manage logins for the partners.
import { useState } from 'react';
import { KeyRound, UserPlus, LogOut } from 'lucide-react';
import { authApi, reportsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fmtAED, fmtDate } from '../utils/format.js';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, DataTable, Field, FormSection, Modal, PageHeader } from '../components/ui/index.jsx';

/** Small clickable number tile used in "Today at a glance" */
function MiniStat({ label, value, to, tone = '' }) {
  const color = tone === 'danger' ? 'var(--danger)' : tone === 'warning' ? 'var(--warning)' : tone === 'success' ? 'var(--success)' : 'var(--text)';
  return (
    <Link to={to} className="card" style={{ padding: '10px 12px', textDecoration: 'none', color: 'inherit', background: 'var(--bg)', boxShadow: 'none' }}>
      <div className="small text-muted">{label}</div>
      <div className="fw-600" style={{ fontSize: 16, color, marginTop: 2 }}>{value}</div>
    </Link>
  );
}

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

export default function SettingsPage() {
  const toast = useToast();
  const { user, logout } = useAuth();
  const dash = useFetch(() => reportsApi.dashboard(), []);
  const k = dash.data?.kpi;
  const isAdmin = user?.role === 'ADMIN';
  const users = useFetch(() => (isAdmin ? authApi.users() : Promise.resolve({ rows: [] })), [isAdmin]);
  const pw = useForm({ currentPassword: '', newPassword: '', confirm: '' });
  const nu = useForm({ username: '', name: '', password: '' });
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetUser, setResetUser] = useState(null);
  const [resetPw, setResetPw] = useState('');

  async function changePassword(e) {
    e.preventDefault();
    if (pw.values.newPassword !== pw.values.confirm) return toast.error('New passwords do not match.');
    setBusy(true);
    try { const r = await authApi.changePassword(pw.values.currentPassword, pw.values.newPassword); toast.success(r.message); pw.reset(); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  }
  async function addUser(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await authApi.createUser(nu.values); toast.success(r.message); nu.reset(); setAddOpen(false); users.reload(); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  }
  async function toggleActive(u) {
    try { await authApi.updateUser(u.id, { active: !u.active }); users.reload(); } catch (err) { toast.error(err); }
  }
  async function doReset(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await authApi.updateUser(resetUser.id, { password: resetPw }); toast.success(r.message); setResetUser(null); setResetPw(''); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Settings" subtitle={isAdmin ? "Your account, your password and the logins of this software" : "Your account and your password"} />
      <div className="grid grid-2">
        <Card title="My account" actions={<Button size="sm" variant="ghost" icon={LogOut} onClick={logout}>Sign out</Button>}>
          <div className="flex items-center gap-12" style={{ marginBottom: 14 }}>
            <div className="avatar" style={{ width: 48, height: 48, fontSize: 17 }}>{initials(user?.name)}</div>
            <div><div className="fw-600" style={{ fontSize: 16 }}>{user?.name}</div><div className="small text-muted">@{user?.username}</div></div>
            <div className="spacer" />
            <Badge tone={isAdmin ? 'primary' : 'neutral'}>{isAdmin ? 'Administrator' : 'Partner login'}</Badge>
          </div>
          <dl className="kv">
            <dt>Username</dt><dd className="mono">{user?.username} <span className="text-muted small">(not case sensitive)</span></dd>
            <dt>Login since</dt><dd>{user?.createdAt ? fmtDate(user.createdAt) : '—'}</dd>
          </dl>
          <div className="small text-muted" style={{ margin: '16px 0 8px', textTransform: 'uppercase', letterSpacing: '.04em', fontWeight: 600 }}>Today at a glance</div>
          <div className="grid grid-3" style={{ gap: 10 }}>
            <MiniStat label="Active customers" value={k ? k.activeCustomers : '…'} to="/customers" />
            <MiniStat label="AMC expiring soon" value={k ? k.expiring : '…'} to="/reminders" tone={k?.expiring ? 'warning' : ''} />
            <MiniStat label="Outstanding" value={k ? fmtAED(k.outstanding) : '…'} to="/outstanding" tone={k?.outstanding ? 'danger' : ''} />
            <MiniStat label="EMI overdue" value={k ? k.emiOverdue : '…'} to="/reminders" tone={k?.emiOverdue ? 'danger' : ''} />
            <MiniStat label="Lead follow-ups due" value={k ? k.leadsDue : '…'} to="/leads" tone={k?.leadsDue ? 'warning' : ''} />
            <MiniStat label="Profit this month" value={k ? fmtAED(k.profitMonth) : '…'} to="/reports" tone={k && k.profitMonth < 0 ? 'danger' : 'success'} />
          </div>
        </Card>
        <Card title="Change my password">
          <form onSubmit={changePassword} className="grid" style={{ gap: 14 }}>
            <Field label="Current password" required><input className="input" type="password" name="currentPassword" value={pw.values.currentPassword} onChange={pw.onChange} required /></Field>
            <Field label="New password" required hint="At least 6 characters"><input className="input" type="password" name="newPassword" value={pw.values.newPassword} onChange={pw.onChange} required minLength={6} /></Field>
            <Field label="Confirm new password" required><input className="input" type="password" name="confirm" value={pw.values.confirm} onChange={pw.onChange} required /></Field>
            <div><Button type="submit" icon={KeyRound} loading={busy}>Update password</Button></div>
          </form>
        </Card>
        {isAdmin && <Card title="Users" actions={<Button size="sm" icon={UserPlus} onClick={() => setAddOpen(true)}>Add user</Button>} tight>
          <DataTable loading={users.loading} rows={users.data?.rows || []} rowKey="id" columns={[
            { key: 'name', header: 'Name', render: (u) => <><div className="fw-600">{u.name}</div><div className="small text-muted">@{u.username}</div></> },
            { key: 'active', header: 'Status', render: (u) => <Badge tone={u.active ? 'success' : 'neutral'}>{u.active ? 'Active' : 'Disabled'}</Badge> },
            { key: 'createdAt', header: 'Added', render: (u) => fmtDate(u.createdAt) },
            { key: 'a', header: '', render: (u) => (
              <div className="row-actions">
                <Button size="sm" variant="secondary" onClick={() => setResetUser(u)}>Reset password</Button>
                {u.id !== user.id && <Button size="sm" variant="ghost" onClick={() => toggleActive(u)}>{u.active ? 'Disable' : 'Enable'}</Button>}
              </div>) },
          ]} />
        </Card>}
      </div>
      <Card className="mt-16" title="About">
        <dl className="kv">
          <dt>Application</dt><dd>DcAMC — DataCare AMC Manager</dd>
          <dt>Frontend</dt><dd>React (Vite) — deploys to Vercel</dd>
          <dt>Backend</dt><dd>Node.js + Express + SQL Server (database DcAmc)</dd>
          <dt>API</dt><dd className="mono">{import.meta.env.VITE_API_URL || '/api'}</dd>
        </dl>
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add user" size="narrow"
        footer={<><Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button><Button type="submit" form="add-user" loading={busy}>Create</Button></>}>
        <form id="add-user" onSubmit={addUser} className="form-stack">
          <FormSection title="Login" cols={1}>
            <Field label="Full name" required><input className="input" name="name" value={nu.values.name} onChange={nu.onChange} required autoFocus /></Field>
            <Field label="Username" required><input className="input" name="username" value={nu.values.username} onChange={nu.onChange} required /></Field>
            <Field label="Password" required hint="At least 6 characters"><input className="input" type="password" name="password" value={nu.values.password} onChange={nu.onChange} required minLength={6} /></Field>
          </FormSection>
        </form>
      </Modal>
      <Modal open={!!resetUser} onClose={() => setResetUser(null)} title={`Reset password — ${resetUser?.name}`} size="narrow"
        footer={<><Button variant="secondary" onClick={() => setResetUser(null)}>Cancel</Button><Button type="submit" form="reset-pw" loading={busy}>Set password</Button></>}>
        <form id="reset-pw" onSubmit={doReset} className="form-stack">
          <FormSection title="New password" cols={1}>
            <Field label="Password" required hint="At least 6 characters"><input className="input" type="password" value={resetPw} onChange={(e) => setResetPw(e.target.value)} required minLength={6} autoFocus /></Field>
          </FormSection>
        </form>
      </Modal>
    </>
  );
}
