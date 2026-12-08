// Add / edit a customer (party master). The end date is calculated live from the start date.
// On create you can also record the advance received at installation (becomes a receipt voucher).
import { useEffect, useState } from 'react';
import { accountsApi, customersApi } from '../api/index.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { contractEnd, fmtDate, fmtMoney, today } from '../utils/format.js';
import { Button, Field, FormSection, Modal } from './ui/index.jsx';

const VERSIONS = ['BASIC', 'PRO', 'ADVANCE', 'ENTERPRISE'];
const MODES = ['CASH', 'BANK', 'CHEQUE', 'ONLINE', 'OTHER'];
const empty = {
  name: '', hdd: '', contactPerson: '', mobile: '', email: '', address: '', city: '', country: 'UAE',
  softwareName: 'DataCare Jewellery ERP', softwareVersion: 'BASIC', serverDetails: '', softwareAmount: '', amcAmount: '', startDate: today(), status: 'ACTIVE', notes: '',
  advanceAmount: '', advanceAccountId: '', advanceDate: today(), advanceMode: 'CASH',
};
const fromRow = (c) => ({
  name: c.NAME, hdd: c.HDD || '', contactPerson: c.CONTACT_PERSON || '', mobile: c.MOBILE || '', email: c.EMAIL || '', address: c.ADDRESS || '', city: c.CITY || '', country: c.COUNTRY || '',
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
  const advance = Number(v.advanceAmount) || 0;
  const remaining = (Number(v.softwareAmount) || 0) - advance;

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
    <Modal open={open} onClose={onClose} size="wide" title={isEdit ? 'Edit customer' : 'New customer'} subtitle={isEdit ? customer.NAME : 'Party master — a jeweller we installed software for'}
      footer={<>
        {!isEdit && <span className="left">Outstanding after advance: <strong>{fmtMoney(remaining)}</strong></span>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="customer-form" loading={saving}>{isEdit ? 'Save changes' : 'Create customer'}</Button>
      </>}>
      <form id="customer-form" onSubmit={save} className="form-stack">
        <FormSection title="Customer" description="Who they are and how to reach them" cols={3}>
          <Field label="Jeweller / shop name" required className="span-2"><input className="input" name="name" value={v.name} onChange={f.onChange} required autoFocus placeholder="Al Noor Jewellers" /></Field>
          <Field label="Customer HDD code" hint="Unique code of this installation"><input className="input mono" name="hdd" value={v.hdd} onChange={(e) => f.set('hdd', e.target.value.toUpperCase())} placeholder="DC0001WBST" maxLength={20} style={{ textTransform: 'uppercase' }} /></Field>
          <Field label="Contact person"><input className="input" name="contactPerson" value={v.contactPerson} onChange={f.onChange} placeholder="Owner / party name" /></Field>
          <Field label="Mobile"><input className="input" name="mobile" value={v.mobile} onChange={f.onChange} placeholder="05x xxx xxxx" /></Field>
          <Field label="Email"><input className="input" type="email" name="email" value={v.email} onChange={f.onChange} placeholder="name@shop.ae" /></Field>
          <Field label="City"><input className="input" name="city" value={v.city} onChange={f.onChange} placeholder="Dubai" /></Field>
          <Field label="Country"><input className="input" name="country" value={v.country} onChange={f.onChange} /></Field>
          <Field label="Address"><input className="input" name="address" value={v.address} onChange={f.onChange} placeholder="Shop no., building, area" /></Field>
        </FormSection>

        <FormSection title="Software & contract" description="End date is automatic: start + 1 year − 1 day" cols={3}>
          <Field label="Software"><input className="input" name="softwareName" value={v.softwareName} onChange={f.onChange} /></Field>
          <Field label="Version">
            <input className="input" list="ver-list" name="softwareVersion" value={v.softwareVersion} onChange={f.onChange} />
            <datalist id="ver-list">{VERSIONS.map((x) => <option key={x} value={x} />)}</datalist>
          </Field>
          <Field label="Status"><select className="select" name="status" value={v.status} onChange={f.onChange}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></Field>
          <Field label="Software amount (AED)" hint="One-time price"><input className="input" type="number" step="0.01" min="0" name="softwareAmount" value={v.softwareAmount} onChange={f.onChange} placeholder="0.00" /></Field>
          <Field label="AMC amount (AED / year)"><input className="input" type="number" step="0.01" min="0" name="amcAmount" value={v.amcAmount} onChange={f.onChange} placeholder="0.00" /></Field>
          <div className="form-grid" style={{ gap: 10 }}>
            <Field label="Start date" required><input className="input" type="date" name="startDate" value={v.startDate} onChange={f.onChange} required /></Field>
            <Field label="End date"><div className="readonly">{v.startDate ? fmtDate(contractEnd(v.startDate)) : '—'}</div></Field>
          </div>
          <Field label="Server details" className="span-2"><textarea className="textarea" name="serverDetails" value={v.serverDetails} onChange={f.onChange} rows={2} placeholder="IP, hosting, login notes …" style={{ minHeight: 60 }} /></Field>
          <Field label="Notes"><textarea className="textarea" name="notes" value={v.notes} onChange={f.onChange} rows={2} style={{ minHeight: 60 }} /></Field>
        </FormSection>

        {!isEdit && (
          <FormSection title="Advance received" description="Optional — saved as a receipt voucher against this customer" cols={4}>
            <Field label="Advance amount (AED)"><input className="input" type="number" step="0.01" min="0" name="advanceAmount" value={v.advanceAmount} onChange={f.onChange} placeholder="0.00" /></Field>
            <Field label="Received by" required={advance > 0}>
              <select className="select" name="advanceAccountId" value={v.advanceAccountId} onChange={f.onChange} required={advance > 0} disabled={!advance}>
                <option value="">— choose —</option>
                {accounts.map((a) => <option key={a.ID} value={a.ID}>{a.NAME}</option>)}
              </select>
            </Field>
            <Field label="Date"><input className="input" type="date" name="advanceDate" value={v.advanceDate} onChange={f.onChange} disabled={!advance} /></Field>
            <Field label="Mode"><select className="select" name="advanceMode" value={v.advanceMode} onChange={f.onChange} disabled={!advance}>{MODES.map((m) => <option key={m} value={m}>{m.charAt(0) + m.slice(1).toLowerCase()}</option>)}</select></Field>
          </FormSection>
        )}
      </form>
    </Modal>
  );
}
