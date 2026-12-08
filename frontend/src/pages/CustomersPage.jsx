// Party master list: search, filter by status, add a customer, open the detail page.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Users } from 'lucide-react';
import { customersApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { fmtDate, fmtMoney, label, toneOf } from '../utils/format.js';
import { Badge, Button, Card, DataTable, EmptyState, Money, PageHeader } from '../components/ui/index.jsx';
import CustomerForm from '../components/CustomerForm.jsx';

export default function CustomersPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const { data, loading, reload } = useFetch(() => customersApi.list({ search, status }), [search, status]);
  const rows = data?.rows || [];
  const totals = rows.reduce((t, c) => ({ billed: t.billed + Number(c.TOTAL_BILLED), received: t.received + Number(c.TOTAL_RECEIVED), out: t.out + c.OUTSTANDING }), { billed: 0, received: 0, out: 0 });

  const columns = [
    { key: 'HDD', header: 'HDD', render: (c) => c.HDD ? <Badge tone="neutral"><span className="mono">{c.HDD}</span></Badge> : <span className="text-light">—</span> },
    { key: 'NAME', header: 'Customer', render: (c) => <><div className="fw-600">{c.NAME}</div><div className="small text-muted">{[c.CONTACT_PERSON, c.CITY].filter(Boolean).join(' · ')}</div></> },
    { key: 'MOBILE', header: 'Contact', render: (c) => <><div>{c.MOBILE || '—'}</div><div className="small text-muted">{c.EMAIL}</div></> },
    { key: 'SOFTWARE_VERSION', header: 'Software', render: (c) => <><div>{c.SOFTWARE_VERSION || '—'}</div><div className="small text-muted">{c.SOFTWARE_NAME}</div></> },
    { key: 'END_DATE', header: 'Contract', render: (c) => <><div className="nowrap">{fmtDate(c.START_DATE)} → {fmtDate(c.END_DATE)}</div><div className="small text-muted">AMC {fmtMoney(c.AMC_AMOUNT)} / yr</div></> },
    { key: 'TOTAL_BILLED', header: 'Billed', num: true, render: (c) => <Money value={c.TOTAL_BILLED} /> },
    { key: 'TOTAL_RECEIVED', header: 'Received', num: true, render: (c) => <Money value={c.TOTAL_RECEIVED} /> },
    { key: 'OUTSTANDING', header: 'Outstanding', num: true, render: (c) => <span className={c.OUTSTANDING > 0 ? 'amount-neg' : 'text-success fw-600'}>{fmtMoney(c.OUTSTANDING)}</span> },
    { key: 'STATUS', header: 'Status', render: (c) => <Badge tone={toneOf(c.STATUS)}>{label(c.STATUS)}</Badge> },
  ];

  return (
    <>
      <PageHeader title="Customers" subtitle="Party master — every jeweller we installed software for" actions={<Button icon={Plus} onClick={() => setFormOpen(true)}>New customer</Button>} />
      <Card tight>
        <div className="toolbar" style={{ padding: '14px 18px 0' }}>
          <div className="search" style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-light)' }} />
            <input className="input" style={{ paddingLeft: 32, width: '100%' }} placeholder="Search name, HDD code, contact, mobile, city…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
          </select>
          <div className="spacer" />
          <span className="text-muted small">{rows.length} customer{rows.length === 1 ? '' : 's'}</span>
        </div>
        {!loading && rows.length === 0 && !search && !status
          ? <EmptyState icon={Users} title="No customers yet" text="Add your first customer to start tracking software, AMC and payments." action={<Button icon={Plus} onClick={() => setFormOpen(true)}>New customer</Button>} />
          : <DataTable columns={columns} rows={rows} loading={loading} onRowClick={(c) => navigate(`/customers/${c.ID}`)} emptyText="No customers match this search."
              footer={<tr><td colSpan={5}>Total</td><td className="num">{fmtMoney(totals.billed)}</td><td className="num">{fmtMoney(totals.received)}</td><td className="num">{fmtMoney(totals.out)}</td><td /></tr>} />}
      </Card>
      <CustomerForm open={formOpen} onClose={() => setFormOpen(false)} onSaved={(r) => { reload(); if (r.id) navigate(`/customers/${r.id}`); }} />
    </>
  );
}
