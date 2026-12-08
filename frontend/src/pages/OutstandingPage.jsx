// Who owes us what: per-customer outstanding, plus overall collected vs paid.
import { useNavigate } from 'react-router-dom';
import { Receipt } from 'lucide-react';
import { reportsApi, accountsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { fmtAED, fmtDate, fmtMoney, label, toneOf } from '../utils/format.js';
import { Badge, Button, Card, DataTable, PageHeader, StatCard } from '../components/ui/index.jsx';
import { useState } from 'react';
import VoucherForm from '../components/VoucherForm.jsx';

export default function OutstandingPage() {
  const navigate = useNavigate();
  const { data, loading, reload } = useFetch(() => reportsApi.outstanding(), []);
  const hisab = useFetch(() => accountsApi.hisab({}), []);
  const [receive, setReceive] = useState(null);
  const t = data?.totals || {};
  const h = hisab.data?.totals || {};

  return (
    <>
      <PageHeader title="Outstanding" subtitle="How much we have collected, how much we have paid, and what customers still owe" />
      <div className="grid grid-4">
        <StatCard label="Total collected (all time)" value={fmtAED(h.income || 0)} hint="All receipt vouchers" tone="success" />
        <StatCard label="Total paid (all time)" value={fmtAED(h.expenses || 0)} hint="All payment vouchers" tone="danger" />
        <StatCard label="Cash in hand (all accounts)" value={fmtAED(h.totalCash || 0)} hint="Company + partners" tone="primary" />
        <StatCard label="Outstanding from customers" value={fmtAED(t.outstanding || 0)} hint={`${t.customers || 0} customer${t.customers === 1 ? '' : 's'} with a balance`} tone="warning" />
      </div>
      <Card className="mt-16" title="Customer-wise outstanding" tight>
        <DataTable loading={loading} rows={data?.rows || []} emptyText="Nobody owes anything. 🎉" columns={[
          { key: 'NAME', header: 'Customer', render: (c) => <><div className="fw-600">{c.NAME}{c.HDD && <span className="text-muted small mono"> · {c.HDD}</span>}</div><div className="small text-muted">{[c.CONTACT_PERSON, c.MOBILE, c.CITY].filter(Boolean).join(' · ')}</div></> },
          { key: 'SOFTWARE_VERSION', header: 'Version' },
          { key: 'END_DATE', header: 'Contract ends', render: (c) => fmtDate(c.END_DATE) },
          { key: 'LAST_RECEIPT_DATE', header: 'Last receipt', render: (c) => fmtDate(c.LAST_RECEIPT_DATE) },
          { key: 'TOTAL_BILLED', header: 'Billed', num: true, render: (c) => fmtMoney(c.TOTAL_BILLED) },
          { key: 'TOTAL_RECEIVED', header: 'Received', num: true, render: (c) => fmtMoney(c.TOTAL_RECEIVED) },
          { key: 'OUTSTANDING', header: 'Outstanding', num: true, render: (c) => <span className={c.OUTSTANDING > 0 ? 'amount-neg' : 'amount-pos'}>{fmtMoney(c.OUTSTANDING)}</span> },
          { key: 'STATUS', header: 'Status', render: (c) => <Badge tone={toneOf(c.STATUS)}>{label(c.STATUS)}</Badge> },
          { key: 'x', header: '', render: (c) => <div className="row-actions"><Button size="sm" variant="secondary" icon={Receipt} onClick={(e) => { e.stopPropagation(); setReceive(c); }}>Receive</Button></div> },
        ]} onRowClick={(c) => navigate(`/customers/${c.ID}`)}
          footer={<tr><td colSpan={4}>Total</td><td className="num">{fmtMoney(t.billed)}</td><td className="num">{fmtMoney(t.received)}</td><td className="num">{fmtMoney(t.outstanding)}</td><td colSpan={2} /></tr>} />
      </Card>
      <VoucherForm open={!!receive} onClose={() => setReceive(null)} defaults={{ vchType: 'RECEIPT', customerId: receive?.ID, amount: receive?.OUTSTANDING > 0 ? receive.OUTSTANDING.toFixed(2) : '' }} onSaved={() => { reload(); hisab.reload(); }} />
    </>
  );
}
