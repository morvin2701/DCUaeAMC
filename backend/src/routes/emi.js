// EMI plans (monthly instalments) and the reminders screen.
import { Router } from 'express';
import { query, one, exec, begin, money, date } from '../config/db.js';
import { wrap, badRequest, notFound } from '../utils/httpError.js';
import { amount, dateField, text, idParam } from '../utils/validate.js';
import { addMonths, addDays, today, daysUntil } from '../utils/dates.js';
import { round2 } from '../services/ledger.js';

const r = Router();

// GET /api/emi/plans?customerId=
r.get('/emi/plans', wrap(async (req, res) => {
  const customerId = req.query.customerId ? idParam(req.query.customerId, 'customer') : null;
  const plans = await query(`SELECT p.*, c.NAME AS CUSTOMER_NAME FROM EMI_PLAN p JOIN CUSTOMER c ON c.ID = p.CUSTOMER_ID
    WHERE (@c IS NULL OR p.CUSTOMER_ID = @c) ORDER BY p.ID DESC`, { c: customerId });
  const installments = await query('SELECT * FROM EMI_INSTALLMENT WHERE (@c IS NULL OR CUSTOMER_ID = @c) ORDER BY PLAN_ID, SEQ_NO', { c: customerId });
  for (const p of plans) p.installments = installments.filter((i) => i.PLAN_ID === p.ID);
  res.json({ success: true, rows: plans });
}));

// POST /api/emi/plans { customerId, totalAmount, installments, startDate, notes }
// Splits the total into equal monthly amounts; the last one absorbs the rounding difference.
r.post('/emi/plans', wrap(async (req, res) => {
  const customerId = idParam(req.body.customerId, 'customer');
  if (!(await one('SELECT ID FROM CUSTOMER WHERE ID = @id', { id: customerId }))) throw notFound('Customer not found');
  const total = amount(req.body, 'totalAmount', { required: true, min: 0.01, label: 'Total amount' });
  const count = parseInt(req.body.installments, 10);
  if (!Number.isInteger(count) || count < 1 || count > 120) throw badRequest('Number of instalments must be between 1 and 120.');
  const start = dateField(req.body, 'startDate', { required: true, label: 'First due date' });
  const notes = text(req.body, 'notes', { max: 300 });

  const each = Math.floor((total / count) * 100) / 100;      // e.g. 10000 / 3 = 3333.33
  const last = round2(total - each * (count - 1));           // 3333.34 so the plan adds up exactly

  const trx = await begin();
  try {
    const plan = await one(`INSERT INTO EMI_PLAN (CUSTOMER_ID, TOTAL_AMOUNT, INSTALLMENTS, START_DATE, NOTES) OUTPUT INSERTED.ID
      VALUES (@c, @t, @n, @s, @notes)`, { c: customerId, t: money(total), n: count, s: date(start), notes }, trx);
    for (let seq = 1; seq <= count; seq++) {
      await exec('INSERT INTO EMI_INSTALLMENT (PLAN_ID, CUSTOMER_ID, SEQ_NO, DUE_DATE, AMOUNT) VALUES (@p, @c, @seq, @due, @amt)',
        { p: plan.ID, c: customerId, seq, due: date(addMonths(start, seq - 1)), amt: money(seq === count ? last : each) }, trx);
    }
    await trx.commit();
    res.status(201).json({ success: true, id: plan.ID, message: `EMI plan created: ${count} instalments.` });
  } catch (e) { await trx.rollback(); throw e; }
}));

// DELETE /api/emi/plans/:id — receipts already linked are kept; they just lose the link
r.delete('/emi/plans/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  if (!(await one('SELECT ID FROM EMI_PLAN WHERE ID = @id', { id }))) throw notFound('Plan not found');
  const trx = await begin();
  try {
    await exec('UPDATE VOUCHER SET INSTALLMENT_ID = NULL WHERE INSTALLMENT_ID IN (SELECT ID FROM EMI_INSTALLMENT WHERE PLAN_ID = @id)', { id }, trx);
    await exec('DELETE FROM EMI_PLAN WHERE ID = @id', { id }, trx); // instalments cascade
    await trx.commit();
    res.json({ success: true, message: 'EMI plan deleted.' });
  } catch (e) { await trx.rollback(); throw e; }
}));

// PUT /api/emi/installments/:id { dueDate, amount } — move or resize one instalment
r.put('/emi/installments/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const inst = await one('SELECT * FROM EMI_INSTALLMENT WHERE ID = @id', { id });
  if (!inst) throw notFound('Instalment not found');
  const due = dateField(req.body, 'dueDate') || inst.DUE_DATE;
  const amt = req.body.amount == null || req.body.amount === '' ? Number(inst.AMOUNT) : amount(req.body, 'amount', { min: 0.01, label: 'Amount' });
  const status = inst.PAID_AMOUNT >= amt - 0.005 ? 'PAID' : inst.PAID_AMOUNT > 0 ? 'PARTIAL' : 'PENDING';
  await exec('UPDATE EMI_INSTALLMENT SET DUE_DATE = @d, AMOUNT = @a, STATUS = @s WHERE ID = @id', { d: date(due), a: money(amt), s: status, id });
  res.json({ success: true, message: 'Instalment updated.' });
}));

/**
 * GET /api/reminders?days=7
 * Everything that needs a phone call:
 *   installments — EMI instalments overdue or due within N days
 *   renewals     — AMC contracts expired or ending within 30 days
 *   followups    — leads whose next follow-up date has arrived
 */
r.get('/reminders', wrap(async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 0), 365);
  const t = today();
  const [installments, renewals, followups] = await Promise.all([
    query(`SELECT i.*, c.NAME AS CUSTOMER_NAME, c.MOBILE, c.CONTACT_PERSON FROM EMI_INSTALLMENT i JOIN CUSTOMER c ON c.ID = i.CUSTOMER_ID
           WHERE i.STATUS <> 'PAID' AND i.DUE_DATE <= @limit ORDER BY i.DUE_DATE, c.NAME`, { limit: addDays(t, days) }),
    query(`SELECT ID, NAME, CONTACT_PERSON, MOBILE, SOFTWARE_VERSION, AMC_AMOUNT, START_DATE, END_DATE FROM CUSTOMER
           WHERE STATUS = 'ACTIVE' AND END_DATE IS NOT NULL AND END_DATE <= @limit ORDER BY END_DATE`, { limit: addDays(t, 30) }),
    query(`SELECT ID, COMPANY_NAME, CONTACT_PERSON, MOBILE, STATUS, NEXT_FOLLOW_UP FROM LEAD
           WHERE STATUS NOT IN ('WON','LOST') AND NEXT_FOLLOW_UP IS NOT NULL AND NEXT_FOLLOW_UP <= @t ORDER BY NEXT_FOLLOW_UP`, { t }),
  ]);
  for (const i of installments) { i.DAYS = daysUntil(i.DUE_DATE); i.BALANCE = round2(i.AMOUNT - i.PAID_AMOUNT); }
  for (const c of renewals) c.DAYS = daysUntil(c.END_DATE);
  for (const l of followups) l.DAYS = daysUntil(l.NEXT_FOLLOW_UP);
  res.json({ success: true, days, installments, renewals, followups });
}));

export default r;
