// Home page: this month's numbers, what is due, and the latest vouchers.
import { Link, useNavigate } from 'react-router-dom';
import { Users, Wallet, TrendingUp, TrendingDown, BellRing, Target, CalendarClock, ArrowRight } from 'lucide-react';
import { reportsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { fmtAED, fmtDate, fmtMoney, label, relativeDays, toneOf } from '../utils/format.js';
import { Badge, Card, PageHeader, Spinner, StatCard } from '../components/ui/index.jsx';

export default function DashboardPage() {
  const { data, loading, error } = useFetch(() => reportsApi.dashboard(), []);
  const navigate = useNavigate();
  if (loading) return <Spinner />;
  if (error) return <div className="card card-body text-danger">{error}</div>;
  const { kpi, expiring, dueSoon, recent } = data;
  const month = new Date().toLocaleString('en', { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Overview for ${month}`} />

      <div className="grid grid-4">
        <StatCard label="Income this month" value={fmtAED(kpi.incomeMonth)} hint={`Year: ${fmtMoney(kpi.incomeYear)}`} icon={TrendingUp} tone="success" />
        <StatCard label="Expenses this month" value={fmtAED(kpi.expenseMonth)} hint={`Year: ${fmtMoney(kpi.expenseYear)}`} icon={TrendingDown} tone="danger" />
        <StatCard label="Profit this month" value={fmtAED(kpi.profitMonth)} hint={`Year: ${fmtMoney(kpi.profitYear)}`} icon={Wallet} tone={kpi.profitMonth >= 0 ? 'primary' : 'danger'} />
        <StatCard label="Total outstanding" value={fmtAED(kpi.outstanding)} hint="Billed − received, all customers" icon={Wallet} tone="warning" />
      </div>
      <div className="grid grid-4 mt-16">
        <StatCard label="Customers" value={kpi.customers} hint={`${kpi.activeCustomers} active`} icon={Users} tone="info" />
        <StatCard label="EMI due (7 days)" value={kpi.emiDueWeek + kpi.emiOverdue} hint={`${kpi.emiOverdue} overdue · ${fmtMoney(kpi.emiAmountDue)} to collect`} icon={BellRing} tone={kpi.emiOverdue ? 'danger' : 'warning'} />
        <StatCard label="AMC expiring (30 days)" value={kpi.expiring} hint="Contracts ending soon" icon={CalendarClock} tone="warning" />
        <StatCard label="Open leads" value={kpi.openLeads} hint={`${kpi.leadsDue} follow-ups due`} icon={Target} tone="primary" />
      </div>

      <div className="grid grid-2 mt-16">
        <Card title="EMI collections due" actions={<Link to="/reminders" className="btn btn-ghost btn-sm">All reminders <ArrowRight size={14} /></Link>} tight>
          {dueSoon.length === 0 && <div className="table-empty">No instalments due in the next 7 days.</div>}
          <div className="list">
            {dueSoon.map((i) => (
              <div key={i.ID} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate(`/customers/${i.CUSTOMER_ID}`)}>
                <div>
                  <div className="title">{i.CUSTOMER_NAME}</div>
                  <div className="sub">Instalment #{i.SEQ_NO} · due {fmtDate(i.DUE_DATE)} · {i.MOBILE || 'no mobile'}</div>
                </div>
                <div className="right">
                  <div className="fw-600 mono">{fmtMoney(i.AMOUNT - i.PAID_AMOUNT)}</div>
                  <Badge tone={i.DAYS < 0 ? 'danger' : 'warning'}>{i.DAYS < 0 ? 'Overdue' : relativeDays(i.DAYS)}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="AMC renewals coming up" actions={<Link to="/customers" className="btn btn-ghost btn-sm">Customers <ArrowRight size={14} /></Link>} tight>
          {expiring.length === 0 && <div className="table-empty">No contracts end in the next 30 days.</div>}
          <div className="list">
            {expiring.map((c) => (
              <div key={c.ID} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate(`/customers/${c.ID}`)}>
                <div>
                  <div className="title">{c.NAME}</div>
                  <div className="sub">Ends {fmtDate(c.END_DATE)} · AMC {fmtMoney(c.AMC_AMOUNT)}</div>
                </div>
                <div className="right"><Badge tone={c.DAYS < 0 ? 'danger' : 'warning'}>{c.DAYS < 0 ? 'Expired' : relativeDays(c.DAYS)}</Badge></div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-16" title="Latest vouchers" actions={<Link to="/vouchers" className="btn btn-ghost btn-sm">All vouchers <ArrowRight size={14} /></Link>} tight>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>Date</th><th>Type</th><th>Party / details</th><th>Account</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {recent.length === 0 && <tr><td colSpan={6} className="table-empty">No vouchers yet. Add the first one from the Vouchers page.</td></tr>}
              {recent.map((v) => (
                <tr key={v.ID}>
                  <td className="mono">{v.VCH_NO}</td>
                  <td className="nowrap">{fmtDate(v.VCH_DATE)}</td>
                  <td><Badge tone={toneOf(v.VCH_TYPE)}>{label(v.VCH_TYPE)}</Badge></td>
                  <td><div className="fw-600">{v.CUSTOMER_NAME || v.CATEGORY}</div><div className="small text-muted truncate" style={{ maxWidth: 320 }}>{v.NARRATION}</div></td>
                  <td>{v.ACCOUNT_NAME}</td>
                  <td className="num fw-600">{fmtMoney(v.AMOUNT)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
