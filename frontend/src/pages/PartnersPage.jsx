// Partners & hisab: who holds how much cash, each partner's profit share, and the settlement.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, FileText, ArrowLeftRight, Info } from 'lucide-react';
import { accountsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { fmtAED, fmtMoney, today } from '../utils/format.js';
import { Badge, Button, Card, DataTable, Field, FormSection, Modal, PageHeader, Spinner, StatCard } from '../components/ui/index.jsx';
import VoucherForm from '../components/VoucherForm.jsx';

export default function PartnersPage() {
  const navigate = useNavigate();
  const [range, setRange] = useState({ from: '', to: '' });
  const { data, loading, error, reload } = useFetch(() => accountsApi.hisab(range), [range]);
  const [edit, setEdit] = useState(null);       // account row being edited, or {} for new
  const [voucher, setVoucher] = useState(null); // defaults for the voucher form
  if (loading && !data) return <Spinner />;
  if (error) return <div className="card card-body text-danger">{error}</div>;
  const { totals, company, partners } = data;
  const periodLabel = range.from || range.to ? `${range.from || 'start'} → ${range.to || 'today'}` : 'all time';

  return (
    <>
      <PageHeader title="Partners & Hisab" subtitle="Cash each account holds, profit share of each partner, and who owes whom"
        actions={<>
          <Button variant="secondary" icon={ArrowLeftRight} onClick={() => setVoucher({ vchType: 'TRANSFER' })}>Transfer</Button>
          <Button variant="secondary" icon={Plus} onClick={() => setVoucher({ vchType: 'DRAWING' })}>Drawing</Button>
          <Button variant="secondary" icon={Plus} onClick={() => setVoucher({ vchType: 'CAPITAL' })}>Capital in</Button>
          <Button icon={Plus} onClick={() => setEdit({})}>Add partner</Button>
        </>} />

      <div className="toolbar">
        <span className="text-muted small">Profit period:</span>
        <input className="input" type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        <input className="input" type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        {(range.from || range.to) && <Button size="sm" variant="ghost" onClick={() => setRange({ from: '', to: '' })}>All time</Button>}
        <div className="spacer" />
        {Math.abs(totals.sharePct - 100) > 0.01 && <Badge tone="warning">Shares add up to {totals.sharePct}% — should be 100%</Badge>}
      </div>

      <div className="grid grid-4">
        <StatCard label={`Income (${periodLabel})`} value={fmtAED(totals.income)} tone="success" />
        <StatCard label={`Expenses (${periodLabel})`} value={fmtAED(totals.expenses)} tone="danger" />
        <StatCard label="Net profit to share" value={fmtAED(totals.profit)} tone={totals.profit >= 0 ? 'primary' : 'danger'} hint="income − expenses" />
        <StatCard label="Cash in hand (all accounts)" value={fmtAED(totals.totalCash)} tone="info" hint="company + partners, all time" />
      </div>

      <Card className="mt-16" title="Partner hisab" tight actions={<span className="small text-muted flex items-center gap-8"><Info size={14} /> Settle = cash held − (profit share + capital − drawings). Positive: holds more than their share. Negative: the firm owes them.</span>}>
        <DataTable rows={partners} emptyText="Add partners to see the hisab." columns={[
          { key: 'NAME', header: 'Partner', render: (a) => <><div className="fw-600">{a.NAME}</div><div className="small text-muted">{a.SHARE_PCT}% share{a.MOBILE ? ` · ${a.MOBILE}` : ''}</div></> },
          { key: 'OPENING_BAL', header: 'Opening', num: true, render: (a) => fmtMoney(a.OPENING_BAL) },
          { key: 'COLLECTED', header: 'Collected', num: true, render: (a) => <span className="text-success">{fmtMoney(a.COLLECTED)}</span> },
          { key: 'PAID', header: 'Paid out', num: true, render: (a) => <span className="text-danger">{fmtMoney(a.PAID)}</span> },
          { key: 'TRANSFER', header: 'Transfers in / out', num: true, render: (a) => <span className="nowrap">{fmtMoney(a.TRANSFER_IN)} / {fmtMoney(a.TRANSFER_OUT)}</span> },
          { key: 'CAPITAL', header: 'Capital in', num: true, render: (a) => fmtMoney(a.CAPITAL) },
          { key: 'DRAWINGS', header: 'Drawings', num: true, render: (a) => fmtMoney(a.DRAWINGS) },
          { key: 'BALANCE', header: 'Holds now', num: true, render: (a) => <span className="fw-600">{fmtMoney(a.BALANCE)}</span> },
          { key: 'PROFIT_SHARE', header: 'Profit share', num: true, render: (a) => fmtMoney(a.PROFIT_SHARE) },
          { key: 'SETTLE', header: 'Settle', num: true, render: (a) => <span className={a.SETTLE > 0.004 ? 'amount-neg' : a.SETTLE < -0.004 ? 'amount-pos' : ''}>{a.SETTLE > 0 ? '+' : ''}{fmtMoney(a.SETTLE)}</span> },
          { key: 'x', header: '', render: (a) => <div className="row-actions"><Button size="sm" variant="ghost" icon={FileText} title="Statement" onClick={() => navigate(`/partners/${a.ID}/statement`)} /><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(a)} /></div> },
        ]} footer={<tr><td>Total</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + Number(a.OPENING_BAL), 0))}</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + Number(a.COLLECTED), 0))}</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + Number(a.PAID), 0))}</td><td /><td className="num">{fmtMoney(partners.reduce((s, a) => s + Number(a.CAPITAL), 0))}</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + Number(a.DRAWINGS), 0))}</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + Number(a.BALANCE), 0))}</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + a.PROFIT_SHARE, 0))}</td><td className="num">{fmtMoney(partners.reduce((s, a) => s + a.SETTLE, 0))}</td><td /></tr>} />
      </Card>

      <Card className="mt-16" title="Company account" tight>
        <DataTable rows={company} emptyText="No company account." columns={[
          { key: 'NAME', header: 'Account', render: (a) => <div className="fw-600">{a.NAME}</div> },
          { key: 'OPENING_BAL', header: 'Opening', num: true, render: (a) => fmtMoney(a.OPENING_BAL) },
          { key: 'COLLECTED', header: 'Collected', num: true, render: (a) => <span className="text-success">{fmtMoney(a.COLLECTED)}</span> },
          { key: 'PAID', header: 'Paid out', num: true, render: (a) => <span className="text-danger">{fmtMoney(a.PAID)}</span> },
          { key: 'TRANSFER', header: 'Transfers in / out', num: true, render: (a) => <span className="nowrap">{fmtMoney(a.TRANSFER_IN)} / {fmtMoney(a.TRANSFER_OUT)}</span> },
          { key: 'BALANCE', header: 'Balance now', num: true, render: (a) => <span className="fw-600">{fmtMoney(a.BALANCE)}</span> },
          { key: 'x', header: '', render: (a) => <div className="row-actions"><Button size="sm" variant="ghost" icon={FileText} title="Statement" onClick={() => navigate(`/partners/${a.ID}/statement`)} /><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(a)} /></div> },
        ]} />
      </Card>

      <AccountModal open={!!edit} account={edit} onClose={() => setEdit(null)} onSaved={reload} />
      <VoucherForm open={!!voucher} onClose={() => setVoucher(null)} defaults={voucher || {}} onSaved={reload} />
    </>
  );
}

/** Add / edit an account (partner or company): name, share %, opening balance */
function AccountModal({ open, account, onClose, onSaved }) {
  const toast = useToast();
  const isEdit = !!account?.ID;
  const f = useForm({ name: account?.NAME || '', kind: account?.KIND || 'PARTNER', sharePct: account?.SHARE_PCT ?? '', openingBal: account?.OPENING_BAL ?? 0, openingDate: account?.OPENING_DATE || today(), mobile: account?.MOBILE || '', email: account?.EMAIL || '', active: account?.ACTIVE ?? true });
  const [saving, setSaving] = useState(false);
  const v = f.values;
  async function save(e) {
    e.preventDefault(); setSaving(true);
    try { const r = isEdit ? await accountsApi.update(account.ID, v) : await accountsApi.create(v); toast.success(r.message); onSaved(); onClose(); }
    catch (err) { toast.error(err); } finally { setSaving(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit account' : 'Add partner / account'} subtitle={isEdit ? account.NAME : 'A partner with a profit share, or a company cash / bank account'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="acc-form" loading={saving}>{isEdit ? 'Save changes' : 'Add'}</Button></>}>
      <form id="acc-form" onSubmit={save} className="form-stack">
        <FormSection title="Account" cols={2}>
          <Field label="Name" required><input className="input" name="name" value={v.name} onChange={f.onChange} required autoFocus /></Field>
          <Field label="Type"><select className="select" name="kind" value={v.kind} onChange={f.onChange}><option value="PARTNER">Partner</option><option value="COMPANY">Company account</option></select></Field>
          {v.kind === 'PARTNER' && <Field label="Profit share %" required><input className="input" type="number" step="0.01" min="0" max="100" name="sharePct" value={v.sharePct} onChange={f.onChange} required /></Field>}
          {isEdit && <Field label="Status"><label className="check" style={{ height: 36 }}><input type="checkbox" name="active" checked={!!v.active} onChange={f.onChange} /> Active</label></Field>}
        </FormSection>
        <FormSection title="Opening balance" description="Cash already held when you started using the software" cols={2}>
          <Field label="Opening balance (AED)"><input className="input" type="number" step="0.01" name="openingBal" value={v.openingBal} onChange={f.onChange} /></Field>
          <Field label="As on"><input className="input" type="date" name="openingDate" value={v.openingDate} onChange={f.onChange} /></Field>
        </FormSection>
        <FormSection title="Contact" cols={2}>
          <Field label="Mobile"><input className="input" name="mobile" value={v.mobile} onChange={f.onChange} /></Field>
          <Field label="Email"><input className="input" type="email" name="email" value={v.email} onChange={f.onChange} /></Field>
        </FormSection>
      </form>
    </Modal>
  );
}
