// The ONE voucher entry form, used from the Vouchers page, the customer page and reminders.
// The visible fields change with the voucher type:
//   RECEIPT  → customer (optional), EMI instalment (optional), received by (account)
//   PAYMENT  → expense category, paid from (account)
//   TRANSFER → from account → to account
//   CAPITAL / DRAWING → partner account only
import { useEffect, useMemo, useState } from 'react';
import { accountsApi, customersApi, vouchersApi } from '../api/index.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { today, fmtDate, fmtMoney } from '../utils/format.js';
import { Button, Field, Modal, Segmented } from './ui/index.jsx';

const TYPES = [
  { value: 'RECEIPT', label: 'Receipt (Income)' },
  { value: 'PAYMENT', label: 'Payment (Expense)' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'CAPITAL', label: 'Capital In' },
  { value: 'DRAWING', label: 'Drawing' },
];
const MODES = ['CASH', 'BANK', 'CHEQUE', 'ONLINE', 'OTHER'];

const empty = (defaults = {}) => ({
  vchType: 'RECEIPT', vchDate: today(), amount: '', accountId: '', toAccountId: '', customerId: '', installmentId: '',
  category: '', payMode: 'CASH', reference: '', narration: '', ...defaults,
});

/** Convert a voucher row from the API (UPPER_CASE) into form values */
const fromRow = (v) => ({
  vchType: v.VCH_TYPE, vchDate: v.VCH_DATE, amount: v.AMOUNT, accountId: v.ACCOUNT_ID, toAccountId: v.TO_ACCOUNT_ID || '', customerId: v.CUSTOMER_ID || '',
  installmentId: v.INSTALLMENT_ID || '', category: v.CATEGORY || '', payMode: v.PAY_MODE, reference: v.REFERENCE || '', narration: v.NARRATION || '',
});

export default function VoucherForm({ open, onClose, onSaved, voucher, defaults }) {
  const toast = useToast();
  const f = useForm(empty(defaults));
  const [accounts, setAccounts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [categories, setCategories] = useState({ RECEIPT: [], PAYMENT: [] });
  const [installments, setInstallments] = useState([]);
  const [saving, setSaving] = useState(false);
  const isEdit = !!voucher;
  const v = f.values;

  // load dropdown data whenever the form opens; reset values for a new entry / fill for edit
  useEffect(() => {
    if (!open) return;
    f.reset(voucher ? fromRow(voucher) : empty(defaults));
    Promise.all([accountsApi.list(), customersApi.list({ status: 'ACTIVE' }), vouchersApi.categories()])
      .then(([a, c, cat]) => { setAccounts(a.rows.filter((x) => x.ACTIVE)); setCustomers(c.rows); setCategories(cat); })
      .catch(toast.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, voucher]);

  // when a customer is chosen for a receipt, offer their unpaid EMI instalments
  useEffect(() => {
    if (!v.customerId || v.vchType !== 'RECEIPT') { setInstallments([]); return; }
    customersApi.get(v.customerId).then((res) => {
      const list = res.plans.flatMap((p) => p.installments).filter((i) => i.STATUS !== 'PAID' || i.ID === Number(v.installmentId));
      setInstallments(list);
    }).catch(() => setInstallments([]));
  }, [v.customerId, v.vchType, v.installmentId]);

  const partnerAccounts = useMemo(() => accounts.filter((a) => a.KIND === 'PARTNER'), [accounts]);
  const accountOptions = ['CAPITAL', 'DRAWING'].includes(v.vchType) ? partnerAccounts : accounts;
  const accountLabel = { RECEIPT: 'Received by', PAYMENT: 'Paid from', TRANSFER: 'From account', CAPITAL: 'Partner', DRAWING: 'Partner' }[v.vchType];

  /** picking an instalment pre-fills the remaining amount */
  function pickInstallment(id) {
    f.set('installmentId', id);
    const inst = installments.find((i) => i.ID === Number(id));
    if (inst && !v.amount) f.set('amount', (inst.AMOUNT - inst.PAID_AMOUNT).toFixed(2));
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...v, accountId: v.accountId || null, toAccountId: v.toAccountId || null, customerId: v.customerId || null, installmentId: v.installmentId || null };
      const res = isEdit ? await vouchersApi.update(voucher.ID, body) : await vouchersApi.create(body);
      toast.success(res.message);
      onSaved?.(res);
      onClose();
    } catch (err) { toast.error(err); }
    finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? `Edit voucher #${voucher.VCH_NO}` : 'New voucher'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="voucher-form" loading={saving}>{isEdit ? 'Save changes' : 'Save voucher'}</Button></>}>
      <form id="voucher-form" onSubmit={save}>
        <div className="mb-16">
          <Segmented value={v.vchType} options={TYPES} onChange={(t) => f.setValues({ ...empty({ vchDate: v.vchDate }), vchType: t, amount: v.amount })} />
        </div>
        <div className="form-grid">
          <Field label="Date" required><input className="input" type="date" name="vchDate" value={v.vchDate} onChange={f.onChange} required /></Field>
          <Field label="Amount (AED)" required><input className="input" type="number" step="0.01" min="0.01" name="amount" value={v.amount} onChange={f.onChange} required placeholder="0.00" /></Field>

          {v.vchType === 'RECEIPT' && (
            <>
              <Field label="Customer" hint="Leave blank for other income">
                <select className="select" name="customerId" value={v.customerId} onChange={(e) => { f.set('customerId', e.target.value); f.set('installmentId', ''); }}>
                  <option value="">— none —</option>
                  {customers.map((c) => <option key={c.ID} value={c.ID}>{c.NAME}{c.OUTSTANDING ? ` (due ${fmtMoney(c.OUTSTANDING)})` : ''}</option>)}
                </select>
              </Field>
              <Field label="EMI instalment" hint={installments.length ? 'Marks the instalment as paid' : 'No pending EMI for this customer'}>
                <select className="select" name="installmentId" value={v.installmentId} onChange={(e) => pickInstallment(e.target.value)} disabled={!installments.length}>
                  <option value="">— not an EMI —</option>
                  {installments.map((i) => <option key={i.ID} value={i.ID}>#{i.SEQ_NO} due {fmtDate(i.DUE_DATE)} — {fmtMoney(i.AMOUNT - i.PAID_AMOUNT)} left</option>)}
                </select>
              </Field>
            </>
          )}

          <Field label={accountLabel} required>
            <select className="select" name="accountId" value={v.accountId} onChange={f.onChange} required>
              <option value="">— choose —</option>
              {accountOptions.map((a) => <option key={a.ID} value={a.ID}>{a.NAME}</option>)}
            </select>
          </Field>

          {v.vchType === 'TRANSFER' && (
            <Field label="To account" required>
              <select className="select" name="toAccountId" value={v.toAccountId} onChange={f.onChange} required>
                <option value="">— choose —</option>
                {accounts.filter((a) => String(a.ID) !== String(v.accountId)).map((a) => <option key={a.ID} value={a.ID}>{a.NAME}</option>)}
              </select>
            </Field>
          )}

          {(v.vchType === 'RECEIPT' || v.vchType === 'PAYMENT') && (
            <Field label={v.vchType === 'PAYMENT' ? 'Expense category' : 'Income category'} required={v.vchType === 'PAYMENT'}>
              <input className="input" list="cat-list" name="category" value={v.category} onChange={f.onChange} placeholder={v.vchType === 'PAYMENT' ? 'Salary, Rent, Hosting …' : 'Software, AMC …'} required={v.vchType === 'PAYMENT'} />
              <datalist id="cat-list">{(categories[v.vchType] || []).map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
          )}

          <Field label="Payment mode">
            <select className="select" name="payMode" value={v.payMode} onChange={f.onChange}>{MODES.map((m) => <option key={m} value={m}>{m.charAt(0) + m.slice(1).toLowerCase()}</option>)}</select>
          </Field>
          <Field label="Reference" hint="Cheque / transfer number"><input className="input" name="reference" value={v.reference} onChange={f.onChange} /></Field>
          <Field label="Details / narration" className="full"><textarea className="textarea" name="narration" value={v.narration} onChange={f.onChange} rows={2} placeholder="What is this entry for?" /></Field>
        </div>
      </form>
    </Modal>
  );
}
