// All vouchers in one list: filter by type / date / account / customer, add, edit, delete.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { vouchersApi, accountsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useToast } from '../context/ToastContext.jsx';
import { fmtDate, fmtMoney, fmtAED, label, toneOf, today } from '../utils/format.js';
import { Badge, Button, Card, ConfirmDialog, DataTable, PageHeader, Segmented, StatCard } from '../components/ui/index.jsx';
import VoucherForm from '../components/VoucherForm.jsx';

const TYPE_OPTIONS = [{ value: '', label: 'All' }, { value: 'RECEIPT', label: 'Receipts' }, { value: 'PAYMENT', label: 'Payments' }, { value: 'TRANSFER', label: 'Transfers' }, { value: 'CAPITAL', label: 'Capital' }, { value: 'DRAWING', label: 'Drawings' }];
const firstOfYear = `${today().slice(0, 4)}-01-01`;

export default function VouchersPage() {
  const toast = useToast();
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ type: '', from: params.get('customerId') ? '' : firstOfYear, to: '', accountId: '', customerId: params.get('customerId') || '', search: '' });
  const [form, setForm] = useState(null);     // null | { voucher } | { defaults }
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useFetch(() => vouchersApi.list(filters), [filters]);
  const accounts = useFetch(() => accountsApi.list(), []);
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }));
  const totals = data?.totals || {};
  const rows = data?.rows || [];

  async function remove() {
    setBusy(true);
    try { const r = await vouchersApi.remove(del.ID); toast.success(r.message); setDel(null); reload(); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  }

  const columns = [
    { key: 'VCH_NO', header: '#', render: (v) => <span className="mono fw-600">{v.VCH_NO}</span>, width: 60 },
    { key: 'VCH_DATE', header: 'Date', render: (v) => <span className="nowrap">{fmtDate(v.VCH_DATE)}</span> },
    { key: 'VCH_TYPE', header: 'Type', render: (v) => <Badge tone={toneOf(v.VCH_TYPE)}>{label(v.VCH_TYPE)}</Badge> },
    { key: 'details', header: 'Party / details', render: (v) => (
      <>
        <div className="fw-600">{v.CUSTOMER_NAME || v.CATEGORY || '—'}</div>
        <div className="small text-muted truncate" style={{ maxWidth: 360 }}>{[v.CUSTOMER_NAME && v.CATEGORY, v.INSTALLMENT_SEQ && `EMI #${v.INSTALLMENT_SEQ}`, v.NARRATION].filter(Boolean).join(' · ')}</div>
      </>) },
    { key: 'ACCOUNT_NAME', header: 'Account', render: (v) => v.VCH_TYPE === 'TRANSFER' ? <span className="nowrap">{v.ACCOUNT_NAME} → {v.TO_ACCOUNT_NAME}</span> : <>{v.ACCOUNT_NAME}<div className="small text-muted">{v.VCH_TYPE === 'RECEIPT' ? 'received by' : v.VCH_TYPE === 'PAYMENT' ? 'paid from' : ''}</div></> },
    { key: 'PAY_MODE', header: 'Mode', render: (v) => <>{label(v.PAY_MODE)}{v.REFERENCE && <div className="small text-muted">{v.REFERENCE}</div>}</> },
    { key: 'AMOUNT', header: 'Amount', num: true, render: (v) => <span className={`fw-600 mono ${v.VCH_TYPE === 'RECEIPT' || v.VCH_TYPE === 'CAPITAL' ? 'text-success' : v.VCH_TYPE === 'PAYMENT' || v.VCH_TYPE === 'DRAWING' ? 'text-danger' : ''}`}>{fmtMoney(v.AMOUNT)}</span> },
    { key: 'x', header: '', render: (v) => <div className="row-actions"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setForm({ voucher: v })} /><Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel(v)} /></div> },
  ];

  return (
    <>
      <PageHeader title="Vouchers" subtitle="One entry screen for every receipt, payment, transfer, capital and drawing" actions={<Button icon={Plus} onClick={() => setForm({ defaults: {} })}>New voucher</Button>} />
      <div className="grid grid-4">
        <StatCard label="Received (income)" value={fmtAED(totals.RECEIPT || 0)} tone="success" hint="in the filtered period" />
        <StatCard label="Paid (expenses)" value={fmtAED(totals.PAYMENT || 0)} tone="danger" hint="in the filtered period" />
        <StatCard label="Profit" value={fmtAED((totals.RECEIPT || 0) - (totals.PAYMENT || 0))} tone="primary" hint="received − paid" />
        <StatCard label="Transfers / capital / drawings" value={<span style={{ fontSize: 15 }}>{fmtMoney(totals.TRANSFER || 0)} / {fmtMoney(totals.CAPITAL || 0)} / {fmtMoney(totals.DRAWING || 0)}</span>} tone="info" />
      </div>
      <Card className="mt-16" tight>
        <div className="toolbar" style={{ padding: '14px 18px 0' }}>
          <Segmented value={filters.type} options={TYPE_OPTIONS} onChange={(v) => set('type', v)} />
          <input className="input" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} title="From" />
          <input className="input" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} title="To" />
          <select className="select" value={filters.accountId} onChange={(e) => set('accountId', e.target.value)}>
            <option value="">All accounts</option>
            {(accounts.data?.rows || []).map((a) => <option key={a.ID} value={a.ID}>{a.NAME}</option>)}
          </select>
          <div className="search" style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-light)' }} />
            <input className="input" style={{ paddingLeft: 32, width: '100%' }} placeholder="Search customer, details, category, #" value={filters.search} onChange={(e) => set('search', e.target.value)} />
          </div>
          {(filters.customerId || filters.from !== firstOfYear || filters.to || filters.type || filters.accountId || filters.search) && <Button variant="ghost" size="sm" onClick={() => setFilters({ type: '', from: firstOfYear, to: '', accountId: '', customerId: '', search: '' })}>Clear</Button>}
        </div>
        <DataTable columns={columns} rows={rows} loading={loading} emptyText="No vouchers for this filter." />
      </Card>
      <VoucherForm open={!!form} onClose={() => setForm(null)} voucher={form?.voucher} defaults={form?.defaults} onSaved={reload} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} loading={busy} title={`Delete voucher #${del?.VCH_NO}?`} message="This removes the entry from all balances and reports." onConfirm={remove} />
    </>
  );
}
