// Dashboard numbers and the graph reports (income, expenses, outstanding).
import { Router } from 'express';
import { query, one, queryMany, date } from '../config/db.js';
import { wrap } from '../utils/httpError.js';
import { today, addDays, daysUntil } from '../utils/dates.js';
import { CUSTOMER_TOTALS_SQL, withOutstanding, round2 } from '../services/ledger.js';

const r = Router();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// GET /api/reports/monthly?year=2026 — one row per month: income, expenses, profit, billed, outstanding at month end
r.get('/reports/monthly', wrap(async (req, res) => {
  const year = parseInt(req.query.year, 10) || Number(today().slice(0, 4));
  const yStart = `${year}-01-01`;
  const yEnd = `${year}-12-31`;
  // totals grouped by month inside the year
  const vouchers = await query(`SELECT MONTH(VCH_DATE) AS M, VCH_TYPE, SUM(AMOUNT) AS TOTAL FROM VOUCHER
    WHERE VCH_DATE BETWEEN @s AND @e AND VCH_TYPE IN ('RECEIPT','PAYMENT') GROUP BY MONTH(VCH_DATE), VCH_TYPE`, { s: date(yStart), e: date(yEnd) });
  const invoices = await query('SELECT MONTH(INV_DATE) AS M, SUM(AMOUNT) AS TOTAL FROM INVOICE WHERE INV_DATE BETWEEN @s AND @e GROUP BY MONTH(INV_DATE)', { s: date(yStart), e: date(yEnd) });
  // what was already billed / received before this year, so outstanding can run cumulatively
  const before = await one(`SELECT
      (SELECT COALESCE(SUM(AMOUNT), 0) FROM INVOICE WHERE INV_DATE < @s) AS BILLED,
      (SELECT COALESCE(SUM(AMOUNT), 0) FROM VOUCHER WHERE VCH_TYPE = 'RECEIPT' AND VCH_DATE < @s) AS RECEIVED`, { s: date(yStart) });
  let billedCum = Number(before.BILLED);
  let receivedCum = Number(before.RECEIVED);
  const rows = MONTHS.map((name, idx) => {
    const m = idx + 1;
    const income = Number(vouchers.find((v) => v.M === m && v.VCH_TYPE === 'RECEIPT')?.TOTAL || 0);
    const expenses = Number(vouchers.find((v) => v.M === m && v.VCH_TYPE === 'PAYMENT')?.TOTAL || 0);
    const billed = Number(invoices.find((i) => i.M === m)?.TOTAL || 0);
    billedCum += billed; receivedCum += income;
    return { month: name, m, income, expenses, profit: round2(income - expenses), billed, outstanding: round2(billedCum - receivedCum) };
  });
  const totals = rows.reduce((t, x) => ({ income: t.income + x.income, expenses: t.expenses + x.expenses, billed: t.billed + x.billed }), { income: 0, expenses: 0, billed: 0 });
  totals.profit = round2(totals.income - totals.expenses);
  const years = (await query("SELECT DISTINCT YEAR(VCH_DATE) AS Y FROM VOUCHER UNION SELECT DISTINCT YEAR(INV_DATE) FROM INVOICE ORDER BY Y DESC")).map((x) => x.Y);
  res.json({ success: true, year, rows, totals, years: years.length ? years : [year] });
}));

// GET /api/reports/categories?year= — expenses and income split by category (for the pie charts)
r.get('/reports/categories', wrap(async (req, res) => {
  const year = parseInt(req.query.year, 10) || Number(today().slice(0, 4));
  const rows = await query(`SELECT VCH_TYPE, COALESCE(CATEGORY, 'Uncategorised') AS CATEGORY, SUM(AMOUNT) AS TOTAL, COUNT(*) AS N FROM VOUCHER
    WHERE YEAR(VCH_DATE) = @y AND VCH_TYPE IN ('RECEIPT','PAYMENT') GROUP BY VCH_TYPE, CATEGORY ORDER BY SUM(AMOUNT) DESC`, { y: year });
  res.json({ success: true, year, income: rows.filter((x) => x.VCH_TYPE === 'RECEIPT'), expenses: rows.filter((x) => x.VCH_TYPE === 'PAYMENT') });
}));

// GET /api/reports/outstanding — every customer with a balance, biggest first
r.get('/reports/outstanding', wrap(async (_req, res) => {
  const rows = (await query(`SELECT c.ID, c.NAME, c.HDD, c.CONTACT_PERSON, c.MOBILE, c.CITY, c.SOFTWARE_VERSION, c.STATUS, c.END_DATE, ${CUSTOMER_TOTALS_SQL} FROM CUSTOMER c`))
    .map(withOutstanding).filter((c) => Math.abs(c.OUTSTANDING) >= 0.01).sort((a, b) => b.OUTSTANDING - a.OUTSTANDING);
  const totals = {
    billed: round2(rows.reduce((s, c) => s + Number(c.TOTAL_BILLED), 0)),
    received: round2(rows.reduce((s, c) => s + Number(c.TOTAL_RECEIVED), 0)),
    outstanding: round2(rows.reduce((s, c) => s + c.OUTSTANDING, 0)),
    customers: rows.length,
  };
  res.json({ success: true, rows, totals });
}));

// GET /api/dashboard — the numbers and lists on the home page
r.get('/dashboard', wrap(async (_req, res) => {
  const t = today();
  const monthStart = `${t.slice(0, 7)}-01`;
  const yearStart = `${t.slice(0, 4)}-01-01`;
  // Everything the home page needs in ONE round trip: eight small SELECTs sent as a single batch.
  // (Eight parallel queries meant eight connections to the SQL Server over the internet on a cold start.)
  const [[kpi], [cust], [outstanding], [leads], [reminders], expiring, dueSoon, recent] = await queryMany(`
    SELECT
        (SELECT COALESCE(SUM(AMOUNT),0) FROM VOUCHER WHERE VCH_TYPE='RECEIPT' AND VCH_DATE >= @m) AS INCOME_MONTH,
        (SELECT COALESCE(SUM(AMOUNT),0) FROM VOUCHER WHERE VCH_TYPE='PAYMENT' AND VCH_DATE >= @m) AS EXPENSE_MONTH,
        (SELECT COALESCE(SUM(AMOUNT),0) FROM VOUCHER WHERE VCH_TYPE='RECEIPT' AND VCH_DATE >= @y) AS INCOME_YEAR,
        (SELECT COALESCE(SUM(AMOUNT),0) FROM VOUCHER WHERE VCH_TYPE='PAYMENT' AND VCH_DATE >= @y) AS EXPENSE_YEAR;
    SELECT COUNT(*) AS TOTAL, SUM(CASE WHEN STATUS='ACTIVE' THEN 1 ELSE 0 END) AS ACTIVE FROM CUSTOMER;
    SELECT (SELECT COALESCE(SUM(AMOUNT),0) FROM INVOICE) - (SELECT COALESCE(SUM(AMOUNT),0) FROM VOUCHER WHERE VCH_TYPE='RECEIPT') AS OUTSTANDING;
    SELECT COUNT(*) AS OPEN_LEADS, SUM(CASE WHEN NEXT_FOLLOW_UP <= @t THEN 1 ELSE 0 END) AS DUE FROM LEAD WHERE STATUS NOT IN ('WON','LOST');
    SELECT SUM(CASE WHEN DUE_DATE < @t THEN 1 ELSE 0 END) AS OVERDUE, SUM(CASE WHEN DUE_DATE BETWEEN @t AND @w THEN 1 ELSE 0 END) AS DUE_WEEK,
         COALESCE(SUM(CASE WHEN DUE_DATE <= @w THEN AMOUNT - PAID_AMOUNT ELSE 0 END),0) AS AMOUNT_DUE FROM EMI_INSTALLMENT WHERE STATUS <> 'PAID';
    SELECT TOP 6 ID, NAME, CONTACT_PERSON, MOBILE, END_DATE, AMC_AMOUNT FROM CUSTOMER WHERE STATUS='ACTIVE' AND END_DATE IS NOT NULL AND END_DATE <= @l30 ORDER BY END_DATE;
    SELECT TOP 6 i.ID, i.DUE_DATE, i.AMOUNT, i.PAID_AMOUNT, i.SEQ_NO, i.STATUS, c.ID AS CUSTOMER_ID, c.NAME AS CUSTOMER_NAME, c.MOBILE
           FROM EMI_INSTALLMENT i JOIN CUSTOMER c ON c.ID = i.CUSTOMER_ID WHERE i.STATUS <> 'PAID' AND i.DUE_DATE <= @w ORDER BY i.DUE_DATE;
    SELECT TOP 8 v.ID, v.VCH_NO, v.VCH_DATE, v.VCH_TYPE, v.AMOUNT, v.CATEGORY, v.NARRATION, a.NAME AS ACCOUNT_NAME, c.NAME AS CUSTOMER_NAME
           FROM VOUCHER v JOIN ACCOUNT a ON a.ID = v.ACCOUNT_ID LEFT JOIN CUSTOMER c ON c.ID = v.CUSTOMER_ID ORDER BY v.VCH_DATE DESC, v.VCH_NO DESC;`,
    { m: date(monthStart), y: date(yearStart), t: date(t), w: date(addDays(t, 7)), l30: date(addDays(t, 30)) });
  for (const c of expiring) c.DAYS = daysUntil(c.END_DATE);
  for (const i of dueSoon) i.DAYS = daysUntil(i.DUE_DATE);
  res.json({
    success: true,
    kpi: {
      incomeMonth: Number(kpi.INCOME_MONTH), expenseMonth: Number(kpi.EXPENSE_MONTH), profitMonth: round2(kpi.INCOME_MONTH - kpi.EXPENSE_MONTH),
      incomeYear: Number(kpi.INCOME_YEAR), expenseYear: Number(kpi.EXPENSE_YEAR), profitYear: round2(kpi.INCOME_YEAR - kpi.EXPENSE_YEAR),
      customers: Number(cust.TOTAL), activeCustomers: Number(cust.ACTIVE || 0), outstanding: round2(outstanding.OUTSTANDING),
      openLeads: Number(leads.OPEN_LEADS), leadsDue: Number(leads.DUE || 0),
      emiOverdue: Number(reminders.OVERDUE || 0), emiDueWeek: Number(reminders.DUE_WEEK || 0), emiAmountDue: Number(reminders.AMOUNT_DUE || 0),
      expiring: expiring.length,
    },
    expiring, dueSoon, recent,
  });
}));

export default r;
