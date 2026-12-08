// Add / edit a customer (party master). The end date is calculated live from the start date.
// On create you can also record the payment taken at installation: none, FULL (software amount paid in one go)
// or PART (an advance). Either becomes a normal RECEIPT voucher against the customer.
import { useEffect, useState } from 'react';
import { accountsApi, customersApi } from '../api/index.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { contractEnd, fmtDate, fmtMoney, today } from '../utils/format.js';
import { Badge, Button, Field, FormSection, Modal, Segmented } from './ui/index.jsx';

const VERSIONS = ['BASIC', 'PRO', 'ADVANCE', 'ENTERPRISE'];
const MODES = ['CASH', 'BANK', 'CHEQUE', 'ONLINE', 'OTHER'];
const empty = {
  name: '', hdd: '', contactPerson: '', mobile: '', email: '', address: '', city: '', country: 'UAE',
  softwareName: 'DataCare Jewellery ERP', softwareVersion: 'BASIC', serverDetails: '', softwareAmount: '', amcAmount: '', startDate: today(), status: 'ACTIVE', notes: '',
  paymentType: 'NONE', paymentAmount: '', paymentAccountId: '', paymentDate: today(), paymentMode: 'CASH',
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
  // Payment at installation: FULL always equals the software amount, PART is whatever was typed.
  const softwareAmount = Number(v.softwareAmount) || 0;
  const paid = v.paymentType === 'FULL' ? softwareAmount : v.paymentType === 'PART' ? Number(v.paymentAmount) || 0 : 0;
  const remaining = softwareAmount - paid;
  const partTooBig = v.paymentType === 'PART' && paid >= softwareAmount && softwareAmount > 0;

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
        {!isEdit && <span className="left">
          {v.paymentType === 'FULL' && softwareAmount > 0 ? <>Outstanding: <strong>{fmtMoney(0)}</strong> <Badge tone="success">Fully paid</Badge></>
            : <>Outstanding after payment: <strong>{fmtMoney(remaining)}</strong></>}
        </span>}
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
          <FormSection title="Payment at installation" description="Optional — saved as a receipt voucher against this customer" cols={4}>
            <div className="full">
              <Segmented value={v.paymentType} onChange={(t) => f.set('paymentType', t)} options={[
                { value: 'NONE', label: 'Nothing received yet' },
                { value: 'FULL', label: 'Full payment' },
                { value: 'PART', label: 'Part payment (advance)' },
              ]} />
            </div>
            {v.paymentType !== 'NONE' && <>
              <Field label={v.paymentType === 'FULL' ? 'Amount received (AED)' : 'Advance amount (AED)'} required
                hint={v.paymentType === 'FULL' ? 'Same as the software amount' : partTooBig ? 'This is the full amount — choose "Full payment" instead' : `Balance ${fmtMoney(remaining)} stays outstanding`}>
                <input className="input" type="number" step="0.01" min="0.01" max={v.paymentType === 'PART' && softwareAmount > 0 ? softwareAmount - 0.01 : undefined} name="paymentAmount"
                  value={v.paymentType === 'FULL' ? (softwareAmount || '') : v.paymentAmount} onChange={f.onChange} readOnly={v.paymentType === 'FULL'} required placeholder="0.00" />
              </Field>
              <Field label="Received by" required>
                <select className="select" name="paymentAccountId" value={v.paymentAccountId} onChange={f.onChange} required>
                  <option value="">— choose —</option>
                  {accounts.map((a) => <option key={a.ID} value={a.ID}>{a.NAME}</option>)}
                </select>
              </Field>
              <Field label="Date" required><input className="input" type="date" name="paymentDate" value={v.paymentDate} onChange={f.onChange} required /></Field>
              <Field label="Mode"><select className="select" name="paymentMode" value={v.paymentMode} onChange={f.onChange}>{MODES.map((m) => <option key={m} value={m}>{m.charAt(0) + m.slice(1).toLowerCase()}</option>)}</select></Field>
            </>}
          </FormSection>
        )}
      </form>
    </Modal>
  );
}
