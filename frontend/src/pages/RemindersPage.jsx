// Everything that needs a phone call: EMI instalments due, AMC contracts expiring, lead follow-ups.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, RefreshCw, Phone } from 'lucide-react';
import { emiApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { fmtDate, fmtMoney, label, relativeDays, toneOf } from '../utils/format.js';
import { Badge, Button, Card, DataTable, PageHeader, Segmented } from '../components/ui/index.jsx';
import VoucherForm from '../components/VoucherForm.jsx';

export default function RemindersPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState(7);
  const { data, loading, reload } = useFetch(() => emiApi.reminders(days), [days]);
  const [receive, setReceive] = useState(null);
  const inst = data?.installments || [];
  const totalDue = inst.reduce((s, i) => s + i.BALANCE, 0);
  const dueBadge = (d) => <Badge tone={d < 0 ? 'danger' : d === 0 ? 'warning' : 'info'}>{d < 0 ? `Overdue ${-d}d` : relativeDays(d)}</Badge>;

  return (
    <>
      <PageHeader title="Reminders" subtitle="Payments to collect, contracts to renew, leads to call"
        actions={<Segmented value={days} onChange={setDays} options={[{ value: 0, label: 'Overdue + today' }, { value: 7, label: 'Next 7 days' }, { value: 30, label: 'Next 30 days' }]} />} />

      <Card title={<h3>EMI collections <span className="text-muted" style={{ fontWeight: 500 }}>· {inst.length} instalment{inst.length === 1 ? '' : 's'} · {fmtMoney(totalDue)} to collect</span></h3>} tight>
        <DataTable loading={loading} rows={inst} emptyText="No instalments due. 👍" columns={[
          { key: 'CUSTOMER_NAME', header: 'Customer', render: (i) => <><div className="fw-600">{i.CUSTOMER_NAME}</div><div className="small text-muted">{[i.CONTACT_PERSON, i.MOBILE].filter(Boolean).join(' · ')}</div></> },
          { key: 'SEQ_NO', header: 'EMI #', render: (i) => `#${i.SEQ_NO}` },
          { key: 'DUE_DATE', header: 'Due date', render: (i) => <>{fmtDate(i.DUE_DATE)} <div className="mt-8">{dueBadge(i.DAYS)}</div></> },
          { key: 'AMOUNT', header: 'Instalment', num: true, render: (i) => fmtMoney(i.AMOUNT) },
          { key: 'BALANCE', header: 'To collect', num: true, render: (i) => <span className="amount-neg">{fmtMoney(i.BALANCE)}</span> },
          { key: 'STATUS', header: 'Status', render: (i) => <Badge tone={toneOf(i.STATUS)}>{label(i.STATUS)}</Badge> },
          { key: 'x', header: '', render: (i) => <div className="row-actions">
              {i.MOBILE && <a className="btn btn-ghost btn-sm" href={`tel:${i.MOBILE}`}><Phone size={14} /></a>}
              <Button size="sm" icon={Receipt} onClick={() => setReceive(i)}>Receive</Button>
            </div> },
        ]} />
      </Card>

      <div className="grid grid-2 mt-16">
        <Card title="AMC renewals (next 30 days)" tight>
          <DataTable loading={loading} rows={data?.renewals || []} emptyText="No contracts ending soon." columns={[
            { key: 'NAME', header: 'Customer', render: (c) => <><div className="fw-600">{c.NAME}</div><div className="small text-muted">{[c.SOFTWARE_VERSION, c.MOBILE].filter(Boolean).join(' · ')}</div></> },
            { key: 'END_DATE', header: 'Ends', render: (c) => <>{fmtDate(c.END_DATE)}<div className="mt-8">{dueBadge(c.DAYS)}</div></> },
            { key: 'AMC_AMOUNT', header: 'AMC', num: true, render: (c) => fmtMoney(c.AMC_AMOUNT) },
            { key: 'x', header: '', render: (c) => <div className="row-actions"><Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => navigate(`/customers/${c.ID}`)}>Open</Button></div> },
          ]} />
        </Card>
        <Card title="Lead follow-ups due" tight>
          <DataTable loading={loading} rows={data?.followups || []} emptyText="No follow-ups due today." columns={[
            { key: 'COMPANY_NAME', header: 'Lead', render: (l) => <><div className="fw-600">{l.COMPANY_NAME}</div><div className="small text-muted">{[l.CONTACT_PERSON, l.MOBILE].filter(Boolean).join(' · ')}</div></> },
            { key: 'STATUS', header: 'Stage', render: (l) => <Badge tone={toneOf(l.STATUS)}>{label(l.STATUS)}</Badge> },
            { key: 'NEXT_FOLLOW_UP', header: 'Follow-up', render: (l) => <>{fmtDate(l.NEXT_FOLLOW_UP)}<div className="mt-8">{dueBadge(l.DAYS)}</div></> },
            { key: 'x', header: '', render: (l) => <div className="row-actions"><Button size="sm" variant="secondary" onClick={() => navigate(`/leads/${l.ID}`)}>Open</Button></div> },
          ]} />
        </Card>
      </div>

      <VoucherForm open={!!receive} onClose={() => setReceive(null)} onSaved={reload}
        defaults={receive ? { vchType: 'RECEIPT', customerId: receive.CUSTOMER_ID, installmentId: receive.ID, amount: receive.BALANCE.toFixed(2), category: 'Software' } : {}} />
    </>
  );
}
