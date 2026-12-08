// Statement of one account (partner or company): every voucher in/out with a running balance.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { accountsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { fmtAED, fmtDate, fmtMoney, label, toneOf } from '../utils/format.js';
import { Badge, Button, Card, DataTable, PageHeader, Spinner, StatCard } from '../components/ui/index.jsx';

export default function AccountStatementPage() {
  const { id } = useParams();
  const [range, setRange] = useState({ from: '', to: '' });
  const { data, loading, error } = useFetch(() => accountsApi.statement(id, range), [id, range]);
  if (loading && !data) return <Spinner />;
  if (error) return <div className="card card-body text-danger">{error}</div>;
  const { account, opening, closing, rows } = data;
  const totalIn = rows.reduce((s, r) => s + r.IN, 0);
  const totalOut = rows.reduce((s, r) => s + r.OUT, 0);

  return (
    <>
      <PageHeader title={<span className="flex items-center gap-12"><Link to="/partners" className="btn btn-ghost btn-icon"><ArrowLeft size={18} /></Link>{account.NAME} — statement</span>}
        subtitle={account.KIND === 'PARTNER' ? `Partner · ${account.SHARE_PCT}% profit share` : 'Company account'}
        actions={<>
          <input className="input" type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} style={{ width: 'auto' }} />
          <input className="input" type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} style={{ width: 'auto' }} />
          <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button>
        </>} />
      <div className="grid grid-4">
        <StatCard label="Opening balance" value={fmtAED(opening)} tone="info" hint={range.from ? `as on ${fmtDate(range.from)}` : 'before any voucher'} />
        <StatCard label="Money in" value={fmtAED(totalIn)} tone="success" />
        <StatCard label="Money out" value={fmtAED(totalOut)} tone="danger" />
        <StatCard label="Closing balance" value={fmtAED(closing)} tone="primary" hint="cash this account holds" />
      </div>
      <Card className="mt-16" tight>
        <DataTable rows={rows} emptyText="No vouchers for this account in the period." columns={[
          { key: 'VCH_DATE', header: 'Date', render: (v) => <span className="nowrap">{fmtDate(v.VCH_DATE)}</span> },
          { key: 'VCH_NO', header: '#', render: (v) => <span className="mono">{v.VCH_NO}</span> },
          { key: 'VCH_TYPE', header: 'Type', render: (v) => <Badge tone={toneOf(v.VCH_TYPE)}>{label(v.VCH_TYPE)}</Badge> },
          { key: 'details', header: 'Details', render: (v) => <><div className="fw-600">{v.VCH_TYPE === 'TRANSFER' ? `${v.ACCOUNT_NAME} → ${v.TO_ACCOUNT_NAME}` : v.CUSTOMER_NAME || v.CATEGORY}</div><div className="small text-muted">{[v.CUSTOMER_NAME && v.CATEGORY, v.NARRATION, v.REFERENCE].filter(Boolean).join(' · ')}</div></> },
          { key: 'IN', header: 'In', num: true, render: (v) => v.IN ? <span className="text-success fw-600">{fmtMoney(v.IN)}</span> : '' },
          { key: 'OUT', header: 'Out', num: true, render: (v) => v.OUT ? <span className="text-danger fw-600">{fmtMoney(v.OUT)}</span> : '' },
          { key: 'RUNNING', header: 'Balance', num: true, render: (v) => <span className="mono fw-600">{fmtMoney(v.RUNNING)}</span> },
        ]} footer={<tr><td colSpan={4}>Total</td><td className="num">{fmtMoney(totalIn)}</td><td className="num">{fmtMoney(totalOut)}</td><td className="num">{fmtMoney(closing)}</td></tr>} />
      </Card>
    </>
  );
}
