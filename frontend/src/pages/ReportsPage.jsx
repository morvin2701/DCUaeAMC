// Graph reports: income vs expenses per month, profit, outstanding trend, category breakdowns.
// Chart colours: income = blue, expenses = red (a colour-blind-safe pair, validated), outstanding = brand blue.
// Profit bars are green/red because sign is also shown by direction (above/below zero).
import { useState } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell } from 'recharts';
import { reportsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { fmtAED, fmtMoney, today } from '../utils/format.js';
import { Card, DataTable, PageHeader, Spinner, StatCard } from '../components/ui/index.jsx';

const COLORS = { income: '#2a7fd4', expenses: '#d64545', outstanding: '#1f4e8c', positive: '#1e9e5a', negative: '#d64545' };
const axisStyle = { fontSize: 12, fill: '#64718a' };
const compact = (n) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : String(n));

/** Shared tooltip: dark box, values in AED */
function MoneyTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#1b2330', color: '#fff', padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>
      <div className="fw-600 mb-8">{label}</div>
      {payload.map((p) => <div key={p.dataKey} className="flex gap-12 justify-between"><span style={{ color: '#cbd5e1' }}>{p.name}</span><span className="mono">{fmtMoney(p.value)}</span></div>)}
    </div>
  );
}

export default function ReportsPage() {
  const [year, setYear] = useState(Number(today().slice(0, 4)));
  const monthly = useFetch(() => reportsApi.monthly(year), [year]);
  const cats = useFetch(() => reportsApi.categories(year), [year]);
  if (monthly.loading && !monthly.data) return <Spinner />;
  if (monthly.error) return <div className="card card-body text-danger">{monthly.error}</div>;
  const { rows, totals, years } = monthly.data;
  const yearOptions = years.includes(year) ? years : [year, ...years];

  return (
    <>
      <PageHeader title="Reports" subtitle="Income, expenses, profit and outstanding — month by month"
        actions={<select className="select" value={year} onChange={(e) => setYear(Number(e.target.value))}>{yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}</select>} />

      <div className="grid grid-4">
        <StatCard label={`Income ${year}`} value={fmtAED(totals.income)} tone="success" />
        <StatCard label={`Expenses ${year}`} value={fmtAED(totals.expenses)} tone="danger" />
        <StatCard label={`Profit ${year}`} value={fmtAED(totals.profit)} tone={totals.profit >= 0 ? 'primary' : 'danger'} hint="income − expenses" />
        <StatCard label={`Billed ${year}`} value={fmtAED(totals.billed)} tone="info" hint="software + AMC charges raised" />
      </div>

      <div className="grid grid-2 mt-16">
        <Card title="Income vs expenses" className="chart-card">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={rows} barGap={2} barCategoryGap="30%">
              <CartesianGrid vertical={false} stroke="#e3e8ef" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={false} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={compact} width={48} />
              <Tooltip content={<MoneyTip />} cursor={{ fill: 'rgba(31,78,140,.06)' }} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="income" name="Income" fill={COLORS.income} radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill={COLORS.expenses} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Profit per month" className="chart-card">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={rows} barCategoryGap="35%">
              <CartesianGrid vertical={false} stroke="#e3e8ef" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={false} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={compact} width={48} />
              <Tooltip content={<MoneyTip />} cursor={{ fill: 'rgba(31,78,140,.06)' }} />
              <Bar dataKey="profit" name="Profit" radius={[4, 4, 0, 0]}>
                {rows.map((r) => <Cell key={r.m} fill={r.profit >= 0 ? COLORS.positive : COLORS.negative} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <div className="grid grid-2 mt-16">
        <Card title="Outstanding at month end" className="chart-card">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={rows}>
              <CartesianGrid vertical={false} stroke="#e3e8ef" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={false} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={compact} width={48} />
              <Tooltip content={<MoneyTip />} />
              <Line type="monotone" dataKey="outstanding" name="Outstanding" stroke={COLORS.outstanding} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Where the money went — expenses by category" className="chart-card">
          <CategoryBars rows={cats.data?.expenses || []} color={COLORS.expenses} loading={cats.loading} empty="No expenses recorded this year." />
        </Card>
      </div>

      <div className="grid grid-2 mt-16">
        <Card title="Where the money came from — income by category" className="chart-card">
          <CategoryBars rows={cats.data?.income || []} color={COLORS.income} loading={cats.loading} empty="No income recorded this year." />
        </Card>
        <Card title={`Month by month — ${year}`} tight>
          <DataTable rows={rows} rowKey="m" columns={[
            { key: 'month', header: 'Month' },
            { key: 'income', header: 'Income', num: true, render: (r) => fmtMoney(r.income) },
            { key: 'expenses', header: 'Expenses', num: true, render: (r) => fmtMoney(r.expenses) },
            { key: 'profit', header: 'Profit', num: true, render: (r) => <span className={r.profit < 0 ? 'text-danger' : ''}>{fmtMoney(r.profit)}</span> },
            { key: 'outstanding', header: 'Outstanding', num: true, render: (r) => fmtMoney(r.outstanding) },
          ]} footer={<tr><td>Total</td><td className="num">{fmtMoney(totals.income)}</td><td className="num">{fmtMoney(totals.expenses)}</td><td className="num">{fmtMoney(totals.profit)}</td><td /></tr>} />
        </Card>
      </div>
    </>
  );
}

/** Horizontal bars, one colour, biggest first (max 8 + "Other") */
function CategoryBars({ rows, color, loading, empty }) {
  if (loading) return <Spinner />;
  if (!rows.length) return <div className="table-empty">{empty}</div>;
  const top = rows.slice(0, 8).map((r) => ({ name: r.CATEGORY, total: Number(r.TOTAL) }));
  const rest = rows.slice(8).reduce((s, r) => s + Number(r.TOTAL), 0);
  if (rest > 0) top.push({ name: 'Other', total: rest });
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, top.length * 34 + 30)}>
      <BarChart data={top} layout="vertical" margin={{ left: 8, right: 48 }} barCategoryGap="28%">
        <CartesianGrid horizontal={false} stroke="#e3e8ef" />
        <XAxis type="number" tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={compact} />
        <YAxis type="category" dataKey="name" tick={axisStyle} axisLine={false} tickLine={false} width={130} />
        <Tooltip content={<MoneyTip />} cursor={{ fill: 'rgba(31,78,140,.06)' }} />
        <Bar dataKey="total" name="Amount" fill={color} radius={[0, 4, 4, 0]} label={{ position: 'right', fontSize: 11, fill: '#64718a', formatter: (v) => fmtMoney(v) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
