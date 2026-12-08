// One customer: details, balance, invoices (charges), receipts, EMI plan, AMC renewal.
import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Pencil, Trash2, RefreshCw, Plus, CalendarPlus, Receipt } from 'lucide-react';
import { customersApi, invoicesApi, emiApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { fmtDate, fmtMoney, fmtAED, label, toneOf, today, addDays, contractEnd, addMonths } from '../utils/format.js';
import { Badge, Button, Card, ConfirmDialog, DataTable, Field, FormSection, Modal, PageHeader, Spinner, StatCard, Tabs } from '../components/ui/index.jsx';
import CustomerForm from '../components/CustomerForm.jsx';
import VoucherForm from '../components/VoucherForm.jsx';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => customersApi.get(id), [id]);
  const [tab, setTab] = useState('receipts');
  const [editOpen, setEditOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [voucher, setVoucher] = useState(null);      // { defaults } when the receipt form is open
  const [renewOpen, setRenewOpen] = useState(false);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [emiOpen, setEmiOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error) return <div className="card card-body text-danger">{error}</div>;
  const { customer: c, invoices, receipts, plans } = data;

  async function run(fn, after) {
    setBusy(true);
    try { const r = await fn(); toast.success(r.message); after?.(); reload(); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-12"><Link to="/customers" className="btn btn-ghost btn-icon"><ArrowLeft size={18} /></Link>{c.NAME} {c.HDD && <Badge tone="neutral"><span className="mono">{c.HDD}</span></Badge>} <Badge tone={toneOf(c.STATUS)}>{label(c.STATUS)}</Badge></span>}
        subtitle={[c.CONTACT_PERSON, c.MOBILE, c.EMAIL, c.CITY].filter(Boolean).join(' · ')}
        actions={<>
          <Button variant="secondary" icon={Receipt} onClick={() => setVoucher({ defaults: { vchType: 'RECEIPT', customerId: c.ID } })}>Receive payment</Button>
          <Button variant="secondary" icon={RefreshCw} onClick={() => setRenewOpen(true)}>Renew AMC</Button>
          <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>
          <Button variant="ghost" icon={Trash2} onClick={() => setDelOpen(true)} title="Delete" />
        </>} />

      <div className="grid grid-4">
        <StatCard label="Total billed" value={fmtAED(c.TOTAL_BILLED)} hint="Software + AMC + other charges" tone="primary" />
        <StatCard label="Total received" value={fmtAED(c.TOTAL_RECEIVED)} hint={c.ADVANCE ? `incl. advance ${fmtMoney(c.ADVANCE)}` : 'All receipts'} tone="success" />
        <StatCard label="Outstanding" value={fmtAED(c.OUTSTANDING)} hint={c.LAST_RECEIPT_DATE ? `Last receipt ${fmtDate(c.LAST_RECEIPT_DATE)}` : 'No receipts yet'} tone={c.OUTSTANDING > 0 ? 'danger' : 'success'} />
        <StatCard label="Contract period" value={<span style={{ fontSize: 16 }}>{fmtDate(c.START_DATE)} → {fmtDate(c.END_DATE)}</span>} hint={`AMC ${fmtMoney(c.AMC_AMOUNT)} / year`} tone="info" />
      </div>

      <div className="grid grid-3 mt-16">
        <Card title="Software & server">
          <dl className="kv">
            <dt>HDD code</dt><dd className="mono">{c.HDD || '—'}</dd>
            <dt>Software</dt><dd>{c.SOFTWARE_NAME || '—'}</dd>
            <dt>Version</dt><dd>{c.SOFTWARE_VERSION || '—'}</dd>
            <dt>Software amount</dt><dd>{fmtMoney(c.SOFTWARE_AMOUNT)}</dd>
            <dt>AMC amount</dt><dd>{fmtMoney(c.AMC_AMOUNT)} / year</dd>
            <dt>Server details</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{c.SERVER_DETAILS || '—'}</dd>
            <dt>Address</dt><dd>{[c.ADDRESS, c.CITY, c.COUNTRY].filter(Boolean).join(', ') || '—'}</dd>
            <dt>Notes</dt><dd>{c.NOTES || '—'}</dd>
          </dl>
        </Card>
        <Card className="span-2" tight>
          <div style={{ padding: '12px 18px 0' }}>
            <Tabs value={tab} onChange={setTab} options={[{ value: 'receipts', label: 'Receipts', count: receipts.length }, { value: 'invoices', label: 'Charges / invoices', count: invoices.length }, { value: 'emi', label: 'EMI plan', count: plans.length }]} />
          </div>
          {tab === 'receipts' && (
            <DataTable rows={receipts} emptyText="No payments received yet." columns={[
              { key: 'VCH_NO', header: '#', render: (v) => <span className="mono">{v.VCH_NO}</span> },
              { key: 'VCH_DATE', header: 'Date', render: (v) => fmtDate(v.VCH_DATE) },
              { key: 'CATEGORY', header: 'For', render: (v) => <>{v.CATEGORY}{v.INSTALLMENT_SEQ ? <span className="text-muted small"> · EMI #{v.INSTALLMENT_SEQ}</span> : null}</> },
              { key: 'ACCOUNT_NAME', header: 'Received by' },
              { key: 'PAY_MODE', header: 'Mode', render: (v) => label(v.PAY_MODE) },
              { key: 'AMOUNT', header: 'Amount', num: true, render: (v) => <span className="fw-600">{fmtMoney(v.AMOUNT)}</span> },
            ]} onRowClick={() => navigate(`/vouchers?customerId=${c.ID}`)} />
          )}
          {tab === 'invoices' && (
            <>
              <div className="flex justify-between items-center" style={{ padding: '0 18px 10px' }}>
                <span className="text-muted small">What the customer owes: software price, each AMC year, extra work.</span>
                <Button size="sm" variant="secondary" icon={Plus} onClick={() => setChargeOpen(true)}>Add charge</Button>
              </div>
              <DataTable rows={invoices} emptyText="No charges." columns={[
                { key: 'INV_DATE', header: 'Date', render: (i) => fmtDate(i.INV_DATE) },
                { key: 'INV_TYPE', header: 'Type', render: (i) => <Badge tone={toneOf(i.INV_TYPE)}>{label(i.INV_TYPE)}</Badge> },
                { key: 'DESCRIPTION', header: 'Description' },
                { key: 'AMOUNT', header: 'Amount', num: true, render: (i) => <span className="fw-600">{fmtMoney(i.AMOUNT)}</span> },
                { key: 'x', header: '', render: (i) => i.INV_TYPE !== 'SOFTWARE' && <div className="row-actions"><Button size="sm" variant="ghost" icon={Trash2} onClick={() => run(() => invoicesApi.remove(i.ID))} /></div> },
              ]} />
            </>
          )}
          {tab === 'emi' && (
            <div style={{ padding: '0 18px 18px' }}>
              {plans.length === 0 && (
                <div className="empty-state" style={{ padding: 24 }}>
                  <p>No EMI plan. If the customer pays monthly, create a plan and the due dates appear in Reminders.</p>
                  <div className="mt-16"><Button icon={CalendarPlus} onClick={() => setEmiOpen(true)}>Create EMI plan</Button></div>
                </div>
              )}
              {plans.map((p) => {
                const paid = p.installments.reduce((s, i) => s + Number(i.PAID_AMOUNT), 0);
                return (
                  <div key={p.ID} className="mb-16">
                    <div className="flex items-center justify-between gap-12 mb-8 flex-wrap">
                      <div><span className="fw-600">{fmtMoney(p.TOTAL_AMOUNT)} in {p.INSTALLMENTS} monthly instalments</span><span className="text-muted small"> · from {fmtDate(p.START_DATE)}{p.NOTES ? ` · ${p.NOTES}` : ''}</span></div>
                      <div className="flex items-center gap-8"><span className="small text-muted">{fmtMoney(paid)} of {fmtMoney(p.TOTAL_AMOUNT)} paid</span><Button size="sm" variant="ghost" icon={Trash2} onClick={() => run(() => emiApi.removePlan(p.ID))} /></div>
                    </div>
                    <div className="progress mb-8"><span style={{ width: `${Math.min(100, (paid / p.TOTAL_AMOUNT) * 100)}%` }} /></div>
                    <DataTable rows={p.installments} columns={[
                      { key: 'SEQ_NO', header: '#' },
                      { key: 'DUE_DATE', header: 'Due date', render: (i) => <span className={i.STATUS !== 'PAID' && i.DUE_DATE < today() ? 'text-danger fw-600' : ''}>{fmtDate(i.DUE_DATE)}</span> },
                      { key: 'AMOUNT', header: 'Amount', num: true, render: (i) => fmtMoney(i.AMOUNT) },
                      { key: 'PAID_AMOUNT', header: 'Paid', num: true, render: (i) => fmtMoney(i.PAID_AMOUNT) },
                      { key: 'STATUS', header: 'Status', render: (i) => <Badge tone={toneOf(i.STATUS)}>{label(i.STATUS)}</Badge> },
                      { key: 'x', header: '', render: (i) => i.STATUS !== 'PAID' && <div className="row-actions"><Button size="sm" variant="secondary" onClick={() => setVoucher({ defaults: { vchType: 'RECEIPT', customerId: c.ID, installmentId: i.ID, amount: (i.AMOUNT - i.PAID_AMOUNT).toFixed(2), category: 'Software' } })}>Receive</Button></div> },
                    ]} />
                  </div>
                );
              })}
              {plans.length > 0 && <Button size="sm" variant="secondary" icon={CalendarPlus} onClick={() => setEmiOpen(true)}>Add another plan</Button>}
            </div>
          )}
        </Card>
      </div>

      <CustomerForm open={editOpen} onClose={() => setEditOpen(false)} customer={c} onSaved={reload} />
      <VoucherForm open={!!voucher} onClose={() => setVoucher(null)} defaults={voucher?.defaults} onSaved={reload} />
      <RenewModal open={renewOpen} onClose={() => setRenewOpen(false)} customer={c} busy={busy} onConfirm={(body) => run(() => customersApi.renew(c.ID, body), () => setRenewOpen(false))} />
      <ChargeModal open={chargeOpen} onClose={() => setChargeOpen(false)} busy={busy} onConfirm={(body) => run(() => invoicesApi.create({ ...body, customerId: c.ID }), () => setChargeOpen(false))} />
      <EmiModal open={emiOpen} onClose={() => setEmiOpen(false)} customer={c} busy={busy} onConfirm={(body) => run(() => emiApi.createPlan({ ...body, customerId: c.ID }), () => { setEmiOpen(false); setTab('emi'); })} />
      <ConfirmDialog open={delOpen} onClose={() => setDelOpen(false)} loading={busy} title="Delete customer?" message={`${c.NAME} and its charges / EMI plan will be removed. Customers with receipts cannot be deleted — mark them inactive instead.`}
        onConfirm={() => run(() => customersApi.remove(c.ID), () => navigate('/customers'))} />
    </>
  );
}

/** Renew AMC: shows the next period and lets you adjust the amount */
function RenewModal({ open, onClose, customer, onConfirm, busy }) {
  const f = useForm({ amount: customer.AMC_AMOUNT, startDate: customer.END_DATE ? addDays(customer.END_DATE, 1) : today() });
  const end = contractEnd(f.values.startDate);
  return (
    <Modal open={open} onClose={onClose} title="Renew AMC" subtitle={`${customer.NAME} — adds an AMC charge and moves the contract forward by one year`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => onConfirm(f.values)} icon={RefreshCw}>Renew</Button></>}>
      <div className="form-stack">
        <FormSection title="New period" cols={3}>
          <Field label="Starts"><input className="input" type="date" name="startDate" value={f.values.startDate} onChange={f.onChange} /></Field>
          <Field label="Ends" hint="Automatic"><div className="readonly">{fmtDate(end)}</div></Field>
          <Field label="AMC amount (AED)"><input className="input" type="number" step="0.01" min="0" name="amount" value={f.values.amount} onChange={f.onChange} /></Field>
        </FormSection>
      </div>
    </Modal>
  );
}

function ChargeModal({ open, onClose, onConfirm, busy }) {
  const f = useForm({ invDate: today(), invType: 'OTHER', description: '', amount: '' });
  return (
    <Modal open={open} onClose={onClose} title="Add charge" subtitle="Extra work or an AMC charge the customer has to pay"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => onConfirm(f.values)} icon={Plus}>Add charge</Button></>}>
      <div className="form-stack">
        <FormSection title="Charge" cols={3}>
          <Field label="Date"><input className="input" type="date" name="invDate" value={f.values.invDate} onChange={f.onChange} /></Field>
          <Field label="Type"><select className="select" name="invType" value={f.values.invType} onChange={f.onChange}><option value="OTHER">Other work / charge</option><option value="AMC">AMC</option></select></Field>
          <Field label="Amount (AED)" required><input className="input" type="number" step="0.01" min="0.01" name="amount" value={f.values.amount} onChange={f.onChange} placeholder="0.00" autoFocus /></Field>
          <Field label="Description" className="full"><input className="input" name="description" value={f.values.description} onChange={f.onChange} placeholder="Extra module, training, visit …" /></Field>
        </FormSection>
      </div>
    </Modal>
  );
}

/** Create EMI plan: preview of the monthly schedule before saving */
function EmiModal({ open, onClose, customer, onConfirm, busy }) {
  const f = useForm({ totalAmount: customer.OUTSTANDING > 0 ? customer.OUTSTANDING : '', installments: 5, startDate: addMonths(today(), 1).slice(0, 8) + '01', notes: '' });
  const n = Math.max(1, parseInt(f.values.installments, 10) || 1);
  const total = Number(f.values.totalAmount) || 0;
  const each = Math.floor((total / n) * 100) / 100;
  return (
    <Modal open={open} onClose={onClose} size="wide" title="Create EMI plan" subtitle={`${customer.NAME} — split the amount into equal monthly instalments`}
      footer={<><span className="left">{total > 0 ? `${fmtMoney(each)} × ${n} months` : ''}</span><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => onConfirm(f.values)} icon={CalendarPlus}>Create plan</Button></>}>
      <div className="form-stack">
        <FormSection title="Plan" cols={4}>
          <Field label="Total amount (AED)" required hint={`Outstanding now: ${fmtMoney(customer.OUTSTANDING)}`}><input className="input" type="number" step="0.01" min="0.01" name="totalAmount" value={f.values.totalAmount} onChange={f.onChange} autoFocus /></Field>
          <Field label="Number of months" required><input className="input" type="number" min="1" max="120" name="installments" value={f.values.installments} onChange={f.onChange} /></Field>
          <Field label="First due date" required><input className="input" type="date" name="startDate" value={f.values.startDate} onChange={f.onChange} /></Field>
          <Field label="Notes"><input className="input" name="notes" value={f.values.notes} onChange={f.onChange} /></Field>
        </FormSection>
        {total > 0 && f.values.startDate && (
          <FormSection title="Schedule preview" description={total - each * n > 0.004 ? `last instalment ${fmtMoney(total - each * (n - 1))} to make the total exact` : ''} cols={1}>
            <div className="flex flex-wrap gap-8">
              {Array.from({ length: Math.min(n, 24) }, (_, i) => <Badge key={i} tone="neutral">#{i + 1} · {fmtDate(addMonths(f.values.startDate, i))} · {fmtMoney(i === n - 1 ? total - each * (n - 1) : each)}</Badge>)}
              {n > 24 && <Badge tone="neutral">… {n - 24} more</Badge>}
            </div>
          </FormSection>
        )}
      </div>
    </Modal>
  );
}
