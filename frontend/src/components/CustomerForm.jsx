// Add / edit a customer (party master). The end date is calculated live from the start date.
// On create you can also record the advance received at installation (becomes a receipt voucher).
import { useEffect, useState } from 'react';
import { accountsApi, customersApi } from '../api/index.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { contractEnd, fmtDate, today } from '../utils/format.js';
import { Button, Field, Modal } from './ui/index.jsx';

const VERSIONS = ['BASIC', 'PRO', 'ADVANCE', 'ENTERPRISE'];
const empty = {
  name: '', contactPerson: '', mobile: '', email: '', address: '', city: '', country: 'UAE',
  softwareName: 'DataCare Jewellery ERP', softwareVersion: 'BASIC', serverDetails: '', softwareAmount: '', amcAmount: '', startDate: today(), status: 'ACTIVE', notes: '',
  advanceAmount: '', advanceAccountId: '', advanceDate: today(), advanceMode: 'CASH',
};
const fromRow = (c) => ({
  name: c.NAME, contactPerson: c.CONTACT_PERSON || '', mobile: c.MOBILE || '', email: c.EMAIL || '', address: c.ADDRESS || '', city: c.CITY || '', country: c.COUNTRY || '',
  softwareName: c.SOFTWARE_NAME || '', softwareVersion: c.SOFTWARE_VERSION || '', serverDetails: c.SERVER_DETAILS || '', softwareAmount: c.SOFTWARE_AMOUNT, amcAmount: c.AMC_AMOUNT,
  startDate: c.START_DATE || '', status: c.STATUS, notes: c.NOTES || '',
});

export default function CustomerForm({ open, onClose, onSaved, customer }) {
  const toast = useToast();
  const f = useForm(empty);
  const [accounts, setAccounts] = useState([]);
  const [saving, setSaving] = useState(false);
  const isEdit = !!customer;
  const v = f.values;

  useEffect(() => {
    if (!open) return;
    f.reset(customer ? fromRow(customer) : empty);
    if (!customer) accountsApi.list().then((r) => setAccounts(r.rows.filter((a) => a.ACTIVE))).catch(toast.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer]);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = isEdit ? await customersApi.update(customer.ID, v) : await customersApi.create(v);
      toast.success(res.message);
      onSaved?.(res);
      onClose();
    } catch (err) { toast.error(err); }
    finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} size="wide" title={isEdit ? `Edit ${customer.NAME}` : 'New customer'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="customer-form" loading={saving}>{isEdit ? 'Save changes' : 'Create customer'}</Button></>}>
      <form id="customer-form" onSubmit={save} className="form-grid">
        <div className="form-section-title" style={{ borderTop: 0, paddingTop: 0, marginTop: 0 }}>Customer details</div>
        <Field label="Jeweller / shop name" required><input className="input" name="name" value={v.name} onChange={f.onChange} required autoFocus /></Field>
        <Field label="Contact person (party name)"><input className="input" name="contactPerson" value={v.contactPerson} onChange={f.onChange} /></Field>
        <Field label="Mobile"><input className="input" name="mobile" value={v.mobile} onChange={f.onChange} placeholder="05x xxx xxxx" /></Field>
        <Field label="Email"><input className="input" type="email" name="email" value={v.email} onChange={f.onChange} /></Field>
        <Field label="City"><input className="input" name="city" value={v.city} onChange={f.onChange} /></Field>
        <Field label="Country"><input className="input" name="country" value={v.country} onChange={f.onChange} /></Field>
        <Field label="Address" className="full"><input className="input" name="address" value={v.address} onChange={f.onChange} /></Field>

        <div className="form-section-title">Software & contract</div>
        <Field label="Software"><input className="input" name="softwareName" value={v.softwareName} onChange={f.onChange} /></Field>
        <Field label="Version">
          <input className="input" list="ver-list" name="softwareVersion" value={v.softwareVersion} onChange={f.onChange} />
          <datalist id="ver-list">{VERSIONS.map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label="Software amount (AED)" hint="One-time price of the software"><input className="input" type="number" step="0.01" min="0" name="softwareAmount" value={v.softwareAmount} onChange={f.onChange} /></Field>
        <Field label="AMC amount (AED / year)"><input className="input" type="number" step="0.01" min="0" name="amcAmount" value={v.amcAmount} onChange={f.onChange} /></Field>
        <Field label="Start date" required><input className="input" type="date" name="startDate" value={v.startDate} onChange={f.onChange} required /></Field>
        <Field label="End date" hint="Automatic: start + 1 year − 1 day"><input className="input" value={v.startDate ? fmtDate(contractEnd(v.startDate)) : ''} readOnly /></Field>
        <Field label="Server details" className="full"><textarea className="textarea" name="serverDetails" value={v.serverDetails} onChange={f.onChange} rows={2} placeholder="IP, hosting, login notes …" /></Field>
        <Field label="Status"><select className="select" name="status" value={v.status} onChange={f.onChange}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></Field>
        <Field label="Notes"><input className="input" name="notes" value={v.notes} onChange={f.onChange} /></Field>

        {!isEdit && (
          <>
            <div className="form-section-title">Advance received (optional)</div>
            <Field label="Advance amount (AED)" hint="Saved as a receipt voucher"><input className="input" type="number" step="0.01" min="0" name="advanceAmount" value={v.advanceAmount} onChange={f.onChange} /></Field>
            <Field label="Received by" required={Number(v.advanceAmount) > 0}>
              <select className="select" name="advanceAccountId" value={v.advanceAccountId} onChange={f.onChange} required={Number(v.advanceAmount) > 0}>
                <option value="">— choose —</option>
                {accounts.map((a) => <option key={a.ID} value={a.ID}>{a.NAME}</option>)}
              </select>
            </Field>
            <Field label="Advance date"><input className="input" type="date" name="advanceDate" value={v.advanceDate} onChange={f.onChange} /></Field>
            <Field label="Payment mode"><select className="select" name="advanceMode" value={v.advanceMode} onChange={f.onChange}>{['CASH', 'BANK', 'CHEQUE', 'ONLINE', 'OTHER'].map((m) => <option key={m} value={m}>{m.charAt(0) + m.slice(1).toLowerCase()}</option>)}</select></Field>
          </>
        )}
      </form>
    </Modal>
  );
}
