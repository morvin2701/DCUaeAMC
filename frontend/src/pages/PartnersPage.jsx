// Partners & hisab, the way the firm does it: collections belong to everyone, profit = income − expenses is split by
// share %, each partner's OWN balance = opening + shares + capital − personal drawings, and Settle shows who must hand
// cash to whom so that everyone ends up holding exactly their share.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, Minus, FileText, ArrowLeftRight, Info } from 'lucide-react';
import { accountsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { fmtAED, fmtDate, fmtMoney, today } from '../utils/format.js';
import { Badge, Button, Card, DataTable, Field, FormSection, Modal, PageHeader, Spinner, StatCard } from '../components/ui/index.jsx';
import VoucherForm from '../components/VoucherForm.jsx';

/**
 * Greedy "who gives whom" plan from the settle figures: partners with a positive settle hold more of the
 * firm's cash than their share and hand it to those with a negative settle, biggest amounts first.
 */
function settlementPlan(partners, company = []) {
  const give = [...partners, ...company].filter((a) => a.SETTLE > 0.004).map((a) => ({ ...a, left: a.SETTLE })).sort((x, y) => y.left - x.left);
  const take = partners.filter((a) => a.SETTLE < -0.004).map((a) => ({ ...a, left: -a.SETTLE })).sort((x, y) => y.left - x.left);
  const plan = [];
  let i = 0, j = 0;
  while (i < give.length && j < take.length) {
    const amt = Math.round(Math.min(give[i].left, take[j].left) * 100) / 100;
    plan.push({ from: give[i], to: take[j], amount: amt });
    give[i].left -= amt; take[j].left -= amt;
    if (give[i].left < 0.005) i++;
    if (take[j].left < 0.005) j++;
  }
  return plan;
}

const sum = (rows, key) => rows.reduce((s, a) => s + Number(a[key] || 0), 0);
/** Settle cell: + means the partner holds other people's share and must pay it out; − means they are still owed. */
const Settle = ({ v }) => v > 0.004 ? <span className="amount-neg nowrap">to give {fmtMoney(v)}</span>
  : v < -0.004 ? <span className="amount-pos nowrap">to receive {fmtMoney(-v)}</span>
  : <span className="text-muted">settled</span>;

export default function PartnersPage() {
  const navigate = useNavigate();
  const [range, setRange] = useState({ from: '', to: '' });
  const { data, loading, error, reload } = useFetch(() => accountsApi.hisab(range), [range]);
  const [edit, setEdit] = useState(null);       // account row being edited (the 3 partners are fixed; no add button)
  const [voucher, setVoucher] = useState(null); // defaults for the voucher form
  if (loading && !data) return <Spinner />;
  if (error) return <div className="card card-body text-danger">{error}</div>;
  const { totals, company, partners, settledUpTo } = data;
  // data.from is the period the server actually used (never earlier than the day after "settled up to")
  const periodLabel = `${data.from ? fmtDate(data.from) : 'start'} → ${data.to ? fmtDate(data.to) : 'today'}`;
  const plan = settlementPlan(partners, company);
  const withCompany = Math.round(-sum(partners, 'SETTLE') * 100) / 100; // partners' money still lying in the company account

  return (
    <>
      <PageHeader title="Partners & Hisab" subtitle="Profit of the period, each partner's share, who holds whose money, and each partner's own balance"
        actions={<>
          <Button variant="secondary" icon={ArrowLeftRight} onClick={() => setVoucher({ vchType: 'TRANSFER' })}>Transfer</Button>
          <Button variant="secondary" icon={Minus} title="Partner took money for personal use" onClick={() => setVoucher({ vchType: 'DRAWING' })}>Drawing</Button>
          <Button variant="secondary" icon={Plus} title="Partner put their own money into the firm" onClick={() => setVoucher({ vchType: 'CAPITAL' })}>Capital in</Button>
        </>} />

      <div className="toolbar">
        <span className="text-muted small">Hisab period:</span>
        <input className="input" type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        <input className="input" type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        {(range.from || range.to) && <Button size="sm" variant="ghost" onClick={() => setRange({ from: '', to: '' })}>Reset</Button>}
        {settledUpTo && <Badge tone="info" title="Opening balances already include every hisab up to this date; earlier vouchers are not counted again">Settled up to {fmtDate(settledUpTo)}</Badge>}
        <div className="spacer" />
        {(totals.sharePct > 100 || totals.sharePct < 99.9) && <Badge tone="warning">Shares add up to {totals.sharePct}% — should be 100% (or 3 × 33.33%)</Badge>}
      </div>

      <div className="grid grid-4">
        <StatCard label={`Income (${periodLabel})`} value={fmtAED(totals.income)} tone="success" hint="all customer receipts, whoever collected" />
        <StatCard label={`Company expenses (${periodLabel})`} value={fmtAED(totals.expenses)} tone="danger" hint="payment vouchers" />
        <StatCard label="Profit to share" value={fmtAED(totals.profit)} tone={totals.profit >= 0 ? 'primary' : 'danger'} hint={`split ${partners.map((a) => `${a.SHARE_PCT}%`).join(' / ')}${totals.undistributed ? ` · ${fmtMoney(totals.undistributed)} not split, stays in company` : ''}`} />
        <StatCard label="Partners' own money" value={fmtAED(totals.ownTotal)} tone="info" hint="opening + profit shares since settled date + capital − drawings" />
      </div>

      <Card className="mt-16" title={`Hisab (${periodLabel})`} tight actions={<span className="small text-muted flex items-center gap-8"><Info size={14} /> Settle: "to receive" = their share is still with someone else (a partner or the company account); "to give" = they hold more than their share.</span>}>
        <DataTable rows={partners} emptyText="Add partners to see the hisab." columns={[
          { key: 'NAME', header: 'Partner', render: (a) => <><div className="fw-600">{a.NAME}</div><div className="small text-muted">{a.SHARE_PCT}% share{a.MOBILE ? ` · ${a.MOBILE}` : ''}</div></> },
          { key: 'COLLECTED', header: 'Collected', num: true, render: (a) => <span className="text-success">{fmtMoney(a.COLLECTED)}</span> },
          { key: 'PAID', header: 'Expenses paid', num: true, render: (a) => <span className="text-danger">{fmtMoney(a.PAID)}</span> },
          { key: 'TRANSFER', header: 'Transfers in / out', num: true, render: (a) => <span className="nowrap">{fmtMoney(a.TRANSFER_IN)} / {fmtMoney(a.TRANSFER_OUT)}</span> },
          { key: 'PROFIT_SHARE', header: 'Profit share', num: true, render: (a) => <span className="fw-600">{fmtMoney(a.PROFIT_SHARE)}</span> },
          { key: 'SETTLE', header: 'Settle', num: true, render: (a) => <Settle v={a.SETTLE} /> },
          { key: 'DRAWINGS', header: 'Capital in / Drawings', num: true, render: (a) => <span className="nowrap">{fmtMoney(a.CAPITAL)} / {fmtMoney(a.DRAWINGS)}</span> },
          { key: 'OPENING_BAL', header: 'Opening', num: true, render: (a) => <span className="text-muted">{fmtMoney(a.OPENING_BAL)}</span> },
          { key: 'OWN_BALANCE', header: 'Own balance', num: true, render: (a) => <span className="fw-600">{fmtMoney(a.OWN_BALANCE)}</span> },
          { key: 'x', header: '', render: (a) => <div className="row-actions"><Button size="sm" variant="ghost" icon={FileText} title="Statement" onClick={() => navigate(`/partners/${a.ID}/statement`)} /><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(a)} /></div> },
        ]} footer={<tr><td>Total</td><td className="num">{fmtMoney(sum(partners, 'COLLECTED'))}</td><td className="num">{fmtMoney(sum(partners, 'PAID'))}</td><td className="num">{fmtMoney(sum(partners, 'TRANSFER_IN'))} / {fmtMoney(sum(partners, 'TRANSFER_OUT'))}</td><td className="num">{fmtMoney(sum(partners, 'PROFIT_SHARE'))}{totals.undistributed ? <div className="small text-muted nowrap">+ {fmtMoney(totals.undistributed)} stays in company</div> : null}</td><td className="num">{Math.abs(withCompany) < 0.005 ? 'balanced' : <span className="text-muted nowrap">{fmtMoney(withCompany)} in company a/c</span>}</td><td className="num">{fmtMoney(sum(partners, 'CAPITAL'))} / {fmtMoney(sum(partners, 'DRAWINGS'))}</td><td className="num">{fmtMoney(sum(partners, 'OPENING_BAL'))}</td><td className="num">{fmtMoney(sum(partners, 'OWN_BALANCE'))}</td><td /></tr>} />
      </Card>

      <div className="grid grid-2 mt-16">
        <Card title="Who gives whom" actions={<span className="small text-muted">to square this period's hisab</span>} tight>
          {plan.length === 0 ? <div className="card-body text-muted">Nothing to settle — everyone has received exactly their share.</div> : (
            <ul className="list">
              {plan.map((p, i) => (
                <li key={i} className="list-item" style={{ justifyContent: 'space-between' }}>
                  <div><span className="fw-600">{p.from.NAME}</span> <span className="text-muted">{p.from.KIND === 'COMPANY' ? 'pays out to' : 'gives'}</span> <span className="fw-600">{p.to.NAME}</span></div>
                  <div className="flex items-center gap-8"><span className="fw-600">{fmtMoney(p.amount)}</span>
                    <Button size="sm" variant="secondary" icon={ArrowLeftRight} onClick={() => setVoucher({ vchType: 'TRANSFER', accountId: p.from.ID, toAccountId: p.to.ID, amount: p.amount, narration: `Hisab settlement (${periodLabel})` })}>Record</Button></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Company account" tight>
          <DataTable rows={company} emptyText="No company account." columns={[
            { key: 'NAME', header: 'Account', render: (a) => <div className="fw-600">{a.NAME}</div> },
            { key: 'COLLECTED', header: 'In', num: true, render: (a) => <span className="text-success">{fmtMoney(Number(a.COLLECTED) + Number(a.TRANSFER_IN) + Number(a.CAPITAL))}</span> },
            { key: 'PAID', header: 'Out', num: true, render: (a) => <span className="text-danger">{fmtMoney(Number(a.PAID) + Number(a.TRANSFER_OUT) + Number(a.DRAWINGS))}</span> },
            { key: 'BALANCE', header: 'Cash now', num: true, render: (a) => <span className="fw-600">{fmtMoney(a.BALANCE)}</span> },
            { key: 'x', header: '', render: (a) => <div className="row-actions"><Button size="sm" variant="ghost" icon={FileText} title="Statement" onClick={() => navigate(`/partners/${a.ID}/statement`)} /><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(a)} /></div> },
          ]} />
        </Card>
      </div>

      <AccountModal open={!!edit} account={edit} onClose={() => setEdit(null)} onSaved={reload} />
      <VoucherForm open={!!voucher} onClose={() => setVoucher(null)} defaults={voucher || {}} onSaved={reload} />
    </>
  );
}

/** Edit an account (partner or company): name, share %, opening balance. Partners are fixed, so there is no add button. */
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
        <FormSection title="Opening balance" description={v.kind === 'PARTNER' ? "The partner's own money after the last hisab (not the firm's cash they were holding)" : "Cash in this account when you started using the software"} cols={2}>
          <Field label="Opening balance (AED)"><input className="input" type="number" step="0.01" name="openingBal" value={v.openingBal} onChange={f.onChange} /></Field>
          <Field label={v.kind === 'PARTNER' ? 'Hisab settled up to' : 'As on'} hint={v.kind === 'PARTNER' ? 'Vouchers on or before this date are already in the opening balance' : undefined}><input className="input" type="date" name="openingDate" value={v.openingDate} onChange={f.onChange} /></Field>
        </FormSection>
        <FormSection title="Contact" cols={2}>
          <Field label="Mobile"><input className="input" name="mobile" value={v.mobile} onChange={f.onChange} /></Field>
          <Field label="Email"><input className="input" type="email" name="email" value={v.email} onChange={f.onChange} /></Field>
        </FormSection>
      </form>
    </Modal>
  );
}
