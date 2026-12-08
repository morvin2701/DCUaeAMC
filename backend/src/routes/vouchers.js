// The one voucher screen: RECEIPT (income) / PAYMENT (expense) / TRANSFER / CAPITAL / DRAWING.
import { Router } from 'express';
import { query, one, exec, begin, money, date } from '../config/db.js';
import { wrap, badRequest, notFound } from '../utils/httpError.js';
import { text, amount, dateField, oneOf, idParam } from '../utils/validate.js';
import { today } from '../utils/dates.js';
import { nextVoucherNo, recalcInstallment } from '../services/ledger.js';

const r = Router();
export const VCH_TYPES = ['RECEIPT', 'PAYMENT', 'TRANSFER', 'CAPITAL', 'DRAWING'];
const PAY_MODES = ['CASH', 'BANK', 'CHEQUE', 'ONLINE', 'OTHER'];

/** Validate the voucher form according to its type. */
async function readVoucher(body) {
  const v = {
    vchDate: dateField(body, 'vchDate') || today(),
    vchType: oneOf(body, 'vchType', VCH_TYPES, { required: true, label: 'Voucher type' }),
    amount: amount(body, 'amount', { required: true, min: 0.01, label: 'Amount' }),
    accountId: body.accountId ? idParam(body.accountId, 'account') : null,
    toAccountId: body.toAccountId ? idParam(body.toAccountId, 'to account') : null,
    customerId: body.customerId ? idParam(body.customerId, 'customer') : null,
    installmentId: body.installmentId ? idParam(body.installmentId, 'instalment') : null,
    category: text(body, 'category', { max: 60 }),
    payMode: oneOf(body, 'payMode', PAY_MODES, { def: 'CASH' }),
    reference: text(body, 'reference', { max: 100 }),
    narration: text(body, 'narration', { max: 500 }),
  };
  if (!v.accountId) throw badRequest(v.vchType === 'RECEIPT' ? 'Choose who received the money.' : v.vchType === 'PAYMENT' ? 'Choose who paid.' : 'Choose the account.');
  const account = await one('SELECT * FROM ACCOUNT WHERE ID = @id', { id: v.accountId });
  if (!account) throw notFound('Account not found');

  switch (v.vchType) {
    case 'RECEIPT':
      if (!v.category) v.category = v.customerId ? 'Software' : 'Other income';
      if (v.installmentId) {
        const inst = await one('SELECT * FROM EMI_INSTALLMENT WHERE ID = @id', { id: v.installmentId });
        if (!inst) throw notFound('Instalment not found');
        if (!v.customerId) v.customerId = inst.CUSTOMER_ID;
        if (inst.CUSTOMER_ID !== v.customerId) throw badRequest('That instalment belongs to another customer.');
      }
      v.toAccountId = null;
      break;
    case 'PAYMENT':
      if (!v.category) throw badRequest('Expense category is required (Salary, Rent, Hosting …).');
      v.toAccountId = null; v.customerId = null; v.installmentId = null;
      break;
    case 'TRANSFER':
      if (!v.toAccountId) throw badRequest('Choose the account that receives the money.');
      if (v.toAccountId === v.accountId) throw badRequest('From and To accounts must be different.');
      if (!(await one('SELECT ID FROM ACCOUNT WHERE ID = @id', { id: v.toAccountId }))) throw notFound('To account not found');
      v.category = 'Transfer'; v.customerId = null; v.installmentId = null;
      break;
    case 'CAPITAL':
    case 'DRAWING':
      if (account.KIND !== 'PARTNER') throw badRequest(`${v.vchType === 'CAPITAL' ? 'Capital' : 'Drawing'} must be on a partner's account.`);
      v.category = v.vchType === 'CAPITAL' ? 'Capital introduced' : 'Partner drawing';
      v.toAccountId = null; v.customerId = null; v.installmentId = null;
      break;
  }
  if (v.customerId && !(await one('SELECT ID FROM CUSTOMER WHERE ID = @id', { id: v.customerId }))) throw notFound('Customer not found');
  return v;
}

const LIST_SQL = `SELECT v.*, a.NAME AS ACCOUNT_NAME, b.NAME AS TO_ACCOUNT_NAME, c.NAME AS CUSTOMER_NAME, i.SEQ_NO AS INSTALLMENT_SEQ
  FROM VOUCHER v
  JOIN ACCOUNT a ON a.ID = v.ACCOUNT_ID
  LEFT JOIN ACCOUNT b ON b.ID = v.TO_ACCOUNT_ID
  LEFT JOIN CUSTOMER c ON c.ID = v.CUSTOMER_ID
  LEFT JOIN EMI_INSTALLMENT i ON i.ID = v.INSTALLMENT_ID`;

// GET /api/vouchers?type=&from=&to=&accountId=&customerId=&search=
r.get('/vouchers', wrap(async (req, res) => {
  const p = {
    type: VCH_TYPES.includes(String(req.query.type || '').toUpperCase()) ? String(req.query.type).toUpperCase() : null,
    from: dateField(req.query, 'from'),
    to: dateField(req.query, 'to'),
    accountId: req.query.accountId ? idParam(req.query.accountId, 'account') : null,
    customerId: req.query.customerId ? idParam(req.query.customerId, 'customer') : null,
    search: `%${String(req.query.search || '').trim()}%`,
  };
  const where = `WHERE (@type IS NULL OR v.VCH_TYPE = @type) AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)
    AND (@accountId IS NULL OR v.ACCOUNT_ID = @accountId OR v.TO_ACCOUNT_ID = @accountId) AND (@customerId IS NULL OR v.CUSTOMER_ID = @customerId)
    AND (@search = '%%' OR c.NAME LIKE @search OR v.NARRATION LIKE @search OR v.CATEGORY LIKE @search OR v.REFERENCE LIKE @search OR CAST(v.VCH_NO AS NVARCHAR) LIKE @search)`;
  const params = { ...p, from: date(p.from), to: date(p.to) };
  const rows = await query(`${LIST_SQL} ${where} ORDER BY v.VCH_DATE DESC, v.VCH_NO DESC`, params);
  // totals of the filtered list, by type, for the summary strip above the table
  const totals = await query(`SELECT v.VCH_TYPE, SUM(v.AMOUNT) AS TOTAL FROM VOUCHER v LEFT JOIN CUSTOMER c ON c.ID = v.CUSTOMER_ID ${where} GROUP BY v.VCH_TYPE`, params);
  res.json({ success: true, rows, totals: Object.fromEntries(totals.map((t) => [t.VCH_TYPE, Number(t.TOTAL)])) });
}));

// GET /api/vouchers/categories — categories already used, for the dropdown suggestions
r.get('/vouchers/categories', wrap(async (_req, res) => {
  const rows = await query("SELECT DISTINCT VCH_TYPE, CATEGORY FROM VOUCHER WHERE CATEGORY IS NOT NULL AND VCH_TYPE IN ('RECEIPT','PAYMENT') ORDER BY VCH_TYPE, CATEGORY");
  const defaults = { RECEIPT: ['Software', 'AMC', 'Advance', 'Other income'], PAYMENT: ['Salary', 'Rent', 'Hosting / Server', 'Travel', 'Office', 'Marketing', 'Software licence', 'Other'] };
  const out = { RECEIPT: new Set(defaults.RECEIPT), PAYMENT: new Set(defaults.PAYMENT) };
  for (const r of rows) out[r.VCH_TYPE]?.add(r.CATEGORY);
  res.json({ success: true, RECEIPT: [...out.RECEIPT], PAYMENT: [...out.PAYMENT] });
}));

r.get('/vouchers/:id', wrap(async (req, res) => {
  const row = await one(`${LIST_SQL} WHERE v.ID = @id`, { id: idParam(req.params.id) });
  if (!row) throw notFound('Voucher not found');
  res.json({ success: true, voucher: row });
}));

// POST /api/vouchers
r.post('/vouchers', wrap(async (req, res) => {
  const v = await readVoucher(req.body);
  const trx = await begin();
  try {
    const no = await nextVoucherNo(trx);
    const row = await one(`INSERT INTO VOUCHER (VCH_NO, VCH_DATE, VCH_TYPE, AMOUNT, ACCOUNT_ID, TO_ACCOUNT_ID, CUSTOMER_ID, INSTALLMENT_ID, CATEGORY, PAY_MODE, REFERENCE, NARRATION)
      OUTPUT INSERTED.ID VALUES (@no, @vchDate, @vchType, @amount, @accountId, @toAccountId, @customerId, @installmentId, @category, @payMode, @reference, @narration)`,
      { ...v, no, vchDate: date(v.vchDate), amount: money(v.amount) }, trx);
    await recalcInstallment(v.installmentId, trx);
    await trx.commit();
    res.status(201).json({ success: true, id: row.ID, vchNo: no, message: `Voucher #${no} saved.` });
  } catch (e) { await trx.rollback(); throw e; }
}));

// PUT /api/vouchers/:id
r.put('/vouchers/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const cur = await one('SELECT * FROM VOUCHER WHERE ID = @id', { id });
  if (!cur) throw notFound('Voucher not found');
  const v = await readVoucher({ ...req.body, vchType: req.body.vchType || cur.VCH_TYPE });
  const trx = await begin();
  try {
    await exec(`UPDATE VOUCHER SET VCH_DATE = @vchDate, VCH_TYPE = @vchType, AMOUNT = @amount, ACCOUNT_ID = @accountId, TO_ACCOUNT_ID = @toAccountId, CUSTOMER_ID = @customerId,
      INSTALLMENT_ID = @installmentId, CATEGORY = @category, PAY_MODE = @payMode, REFERENCE = @reference, NARRATION = @narration, UPDATED_AT = SYSUTCDATETIME() WHERE ID = @id`,
      { ...v, id, vchDate: date(v.vchDate), amount: money(v.amount) }, trx);
    await recalcInstallment(cur.INSTALLMENT_ID, trx); // the old instalment (if the link moved)
    await recalcInstallment(v.installmentId, trx);
    await trx.commit();
    res.json({ success: true, message: `Voucher #${cur.VCH_NO} updated.` });
  } catch (e) { await trx.rollback(); throw e; }
}));

// DELETE /api/vouchers/:id
r.delete('/vouchers/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const cur = await one('SELECT * FROM VOUCHER WHERE ID = @id', { id });
  if (!cur) throw notFound('Voucher not found');
  const trx = await begin();
  try {
    await exec('DELETE FROM VOUCHER WHERE ID = @id', { id }, trx);
    await recalcInstallment(cur.INSTALLMENT_ID, trx);
    await trx.commit();
    res.json({ success: true, message: `Voucher #${cur.VCH_NO} deleted.` });
  } catch (e) { await trx.rollback(); throw e; }
}));

export default r;
