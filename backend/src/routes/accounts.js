// Accounts (company + partners), their balances, statements and the partner "hisab".
import { Router } from 'express';
import { query, one, exec, money, date } from '../config/db.js';
import { wrap, badRequest, notFound } from '../utils/httpError.js';
import { text, amount, dateField, oneOf, idParam } from '../utils/validate.js';
import { ACCOUNT_BALANCE_SQL, profitSummary, round2 } from '../services/ledger.js';

const r = Router();

// GET /api/accounts — every account with its current cash balance
r.get('/accounts', wrap(async (_req, res) => {
  const rows = await query(`SELECT a.*, ${ACCOUNT_BALANCE_SQL} FROM ACCOUNT a ORDER BY CASE a.KIND WHEN 'COMPANY' THEN 0 ELSE 1 END, a.NAME`);
  res.json({ success: true, rows });
}));

function readAccount(body) {
  return {
    name: text(body, 'name', { required: true, max: 100, label: 'Name' }),
    kind: oneOf(body, 'kind', ['COMPANY', 'PARTNER'], { def: 'PARTNER' }),
    sharePct: amount(body, 'sharePct', { label: 'Profit share %' }),
    openingBal: amount(body, 'openingBal', { min: -1e12, label: 'Opening balance' }),
    openingDate: dateField(body, 'openingDate'),
    mobile: text(body, 'mobile', { max: 20 }),
    email: text(body, 'email', { max: 100 }),
    active: body.active == null ? 1 : (body.active ? 1 : 0),
  };
}

r.post('/accounts', wrap(async (req, res) => {
  const a = readAccount(req.body);
  await exec('INSERT INTO ACCOUNT (NAME, KIND, SHARE_PCT, OPENING_BAL, OPENING_DATE, MOBILE, EMAIL, ACTIVE) VALUES (@name, @kind, @sharePct, @openingBal, @openingDate, @mobile, @email, @active)',
    { ...a, sharePct: money(a.sharePct), openingBal: money(a.openingBal), openingDate: date(a.openingDate) });
  res.status(201).json({ success: true, message: 'Account created.' });
}));

r.put('/accounts/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  if (!(await one('SELECT ID FROM ACCOUNT WHERE ID = @id', { id }))) throw notFound('Account not found');
  const a = readAccount(req.body);
  await exec('UPDATE ACCOUNT SET NAME = @name, KIND = @kind, SHARE_PCT = @sharePct, OPENING_BAL = @openingBal, OPENING_DATE = @openingDate, MOBILE = @mobile, EMAIL = @email, ACTIVE = @active WHERE ID = @id',
    { ...a, id, sharePct: money(a.sharePct), openingBal: money(a.openingBal), openingDate: date(a.openingDate) });
  res.json({ success: true, message: 'Account updated.' });
}));

r.delete('/accounts/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const used = await one('SELECT COUNT(*) AS N FROM VOUCHER WHERE ACCOUNT_ID = @id OR TO_ACCOUNT_ID = @id', { id });
  if (used.N > 0) throw badRequest('This account has vouchers and cannot be deleted. Mark it inactive instead.');
  if (!(await exec('DELETE FROM ACCOUNT WHERE ID = @id', { id }))) throw notFound('Account not found');
  res.json({ success: true, message: 'Account deleted.' });
}));

// GET /api/accounts/:id/statement?from=&to= — every voucher touching this account with a running balance
r.get('/accounts/:id/statement', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const account = await one(`SELECT a.*, ${ACCOUNT_BALANCE_SQL} FROM ACCOUNT a WHERE a.ID = @id`, { id });
  if (!account) throw notFound('Account not found');
  const from = dateField(req.query, 'from');
  const to = dateField(req.query, 'to');
  // Balance brought forward = opening + everything before "from"
  const before = from ? await one(`SELECT COALESCE(SUM(CASE WHEN (v.VCH_TYPE IN ('RECEIPT','CAPITAL') AND v.ACCOUNT_ID = @id) OR (v.VCH_TYPE = 'TRANSFER' AND v.TO_ACCOUNT_ID = @id) THEN v.AMOUNT ELSE -v.AMOUNT END), 0) AS S
      FROM VOUCHER v WHERE (v.ACCOUNT_ID = @id OR v.TO_ACCOUNT_ID = @id) AND v.VCH_DATE < @from`, { id, from: date(from) }) : { S: 0 };
  const rows = await query(`SELECT v.*, a.NAME AS ACCOUNT_NAME, b.NAME AS TO_ACCOUNT_NAME, c.NAME AS CUSTOMER_NAME
    FROM VOUCHER v JOIN ACCOUNT a ON a.ID = v.ACCOUNT_ID LEFT JOIN ACCOUNT b ON b.ID = v.TO_ACCOUNT_ID LEFT JOIN CUSTOMER c ON c.ID = v.CUSTOMER_ID
    WHERE (v.ACCOUNT_ID = @id OR v.TO_ACCOUNT_ID = @id) AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)
    ORDER BY v.VCH_DATE, v.VCH_NO`, { id, from: date(from), to: date(to) });
  let running = round2(Number(account.OPENING_BAL) + Number(before.S));
  const opening = running;
  for (const v of rows) {
    // money IN: receipt / capital on this account, or a transfer arriving here. Everything else is money OUT.
    const isIn = (['RECEIPT', 'CAPITAL'].includes(v.VCH_TYPE) && v.ACCOUNT_ID === id) || (v.VCH_TYPE === 'TRANSFER' && v.TO_ACCOUNT_ID === id);
    v.IN = isIn ? Number(v.AMOUNT) : 0;
    v.OUT = isIn ? 0 : Number(v.AMOUNT);
    running = round2(running + v.IN - v.OUT);
    v.RUNNING = running;
  }
  res.json({ success: true, account, opening, closing: running, rows });
}));

/**
 * GET /api/hisab?from=&to=
 * The partners' settlement, like the "hisab manual" sheet:
 *   profit      = income − expenses in the period
 *   profitShare = profit × SHARE_PCT
 *   claim       = profitShare + capital put in − drawings taken   (what the firm owes the partner)
 *   holds       = cash the partner's account holds right now (all time)
 *   settle      = holds − claim  (+ partner holds more than their share, − the firm owes them)
 */
r.get('/hisab', wrap(async (req, res) => {
  const from = dateField(req.query, 'from');
  const to = dateField(req.query, 'to');
  const totals = await profitSummary(from, to);
  const accounts = await query(`SELECT a.*, ${ACCOUNT_BALANCE_SQL},
      COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'RECEIPT'  AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)), 0) AS COLLECTED,
      COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'PAYMENT'  AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)), 0) AS PAID,
      COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'CAPITAL'  AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)), 0) AS CAPITAL,
      COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'DRAWING'  AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)), 0) AS DRAWINGS,
      COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.TO_ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'TRANSFER' AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)), 0) AS TRANSFER_IN,
      COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'TRANSFER' AND (@from IS NULL OR v.VCH_DATE >= @from) AND (@to IS NULL OR v.VCH_DATE <= @to)), 0) AS TRANSFER_OUT
    FROM ACCOUNT a WHERE a.ACTIVE = 1 ORDER BY CASE a.KIND WHEN 'COMPANY' THEN 0 ELSE 1 END, a.NAME`, { from: date(from), to: date(to) });

  const partners = accounts.filter((a) => a.KIND === 'PARTNER').map((a) => ({ ...a, PROFIT_SHARE: round2(totals.profit * Number(a.SHARE_PCT) / 100) }));
  // 33.34 / 33.33 / 33.33 of 3300 rounds to 1100.22 + 1099.89 + 1099.89 = 3300.00, but other profits can be a cent off:
  // give that rounding difference to the partner with the biggest share so the shares always add up to the profit.
  if (partners.length) {
    const diff = round2(totals.profit - partners.reduce((s, a) => s + a.PROFIT_SHARE, 0));
    if (diff !== 0) { const big = partners.reduce((m, a) => (Number(a.SHARE_PCT) > Number(m.SHARE_PCT) ? a : m)); big.PROFIT_SHARE = round2(big.PROFIT_SHARE + diff); }
  }
  for (const a of partners) {
    a.CLAIM = round2(a.PROFIT_SHARE + Number(a.CAPITAL) - Number(a.DRAWINGS)); // what the firm owes the partner
    a.SETTLE = round2(Number(a.BALANCE) - a.CLAIM);                               // + holds more than owed, − the firm owes them
  }
  const company = accounts.filter((a) => a.KIND === 'COMPANY');
  const totalCash = round2(accounts.reduce((s, a) => s + Number(a.BALANCE), 0));
  const sharePct = round2(partners.reduce((s, a) => s + Number(a.SHARE_PCT), 0));
  res.json({ success: true, from, to, totals: { ...totals, totalCash, sharePct }, company, partners });
}));

export default r;
