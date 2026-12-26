// Accounts (company + partners), their balances, statements and the partner "hisab".
import { Router } from 'express';
import { query, one, exec, money, date } from '../config/db.js';
import { wrap, badRequest, notFound } from '../utils/httpError.js';
import { text, amount, dateField, oneOf, idParam } from '../utils/validate.js';
import { ACCOUNT_BALANCE_SQL, profitSummary, round2 } from '../services/ledger.js';
import { addDays } from '../utils/dates.js';

const r = Router();

// GET /api/accounts — every account with its current cash balance
/** Company account first, then partners alphabetically (sorting is done in JS, see the note in /hisab). */
const byKindThenName = (x, y) => (x.KIND === 'COMPANY' ? 0 : 1) - (y.KIND === 'COMPANY' ? 0 : 1) || String(x.NAME).localeCompare(String(y.NAME));

r.get('/accounts', wrap(async (_req, res) => {
  const rows = await query(`SELECT a.*, ${ACCOUNT_BALANCE_SQL} FROM ACCOUNT a`);
  rows.sort(byKindThenName);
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

/** Sum of one voucher type on an account, optionally limited to a date window (all params may be NULL). */
const sumSql = (type, col = 'v.ACCOUNT_ID', from = '@from', to = '@to') =>
  `COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE ${col} = a.ID AND v.VCH_TYPE = '${type}' AND (${from} IS NULL OR v.VCH_DATE >= ${from}) AND (${to} IS NULL OR v.VCH_DATE <= ${to})), 0)`;

/**
 * Split a profit between partners strictly by SHARE_PCT (33.33% each): every partner gets exactly profit × pct.
 * Whatever is left after rounding (with 3 × 33.33% that is 0.01% of the profit) is NOT given to anyone;
 * it stays in the company account. Returns { shares: [...], left }.
 */
function splitProfit(profit, partners) {
  const shares = partners.map((a) => round2(profit * Number(a.SHARE_PCT) / 100));
  const left = round2(profit - shares.reduce((s, x) => s + x, 0));
  return { shares, left };
}

/**
 * GET /api/hisab?from=&to=
 * The partners' settlement, the way the firm actually does it every month:
 *   - Customer collections are the FIRM's money, whoever's hand they landed in.
 *   - Profit for the period = income − company expenses; each partner gets profit × SHARE_PCT.
 *   - A partner's BALANCE is their OWN money: opening + profit shares + capital put in − personal drawings.
 *     (Opening balance = what was theirs after the last hisab, so it is never "settled" again.)
 *   - SETTLE says who is holding whose share:
 *         settle = collected − company expenses paid + transfers in − transfers out − profit share
 *     + the partner holds more of the firm's cash than their share: they must give it to the others.
 *     − the partner is owed money (they paid expenses from their pocket, or someone else collected their share).
 *     Settles of all partners add up to 0 when every rupee passed through a partner (the company account can hold the rest).
 *
 * "Settled up to": the partners' opening balances already contain every hisab done by hand up to their opening
 * date, so vouchers on or before that date are NOT counted again. The cutoff is the latest partner opening date.
 * The date window (from/to) picks the period being settled (from is clamped to the day after the cutoff).
 * OWN_BALANCE is a running figure: opening + every share since the cutoff up to `to` (or today), whatever `from` is.
 */
r.get('/hisab', wrap(async (req, res) => {
  const cut = await one("SELECT MAX(OPENING_DATE) AS D FROM ACCOUNT WHERE KIND = 'PARTNER' AND ACTIVE = 1");
  const settledUpTo = cut?.D || null;                       // 'YYYY-MM-DD' or null when no partner has a date
  const start = settledUpTo ? addDays(settledUpTo, 1) : null;
  const askedFrom = dateField(req.query, 'from');
  const from = askedFrom && (!start || askedFrom > start) ? askedFrom : start;
  const to = dateField(req.query, 'to');
  const period = await profitSummary(from, to);       // this period: for the cards and the settlement
  const cumulative = await profitSummary(start, to);  // everything since the cutoff: for the running balance
  const accounts = await query(`SELECT a.*, ${ACCOUNT_BALANCE_SQL},
      ${sumSql('RECEIPT')}  AS COLLECTED,
      ${sumSql('PAYMENT')}  AS PAID,
      ${sumSql('CAPITAL')}  AS CAPITAL,
      ${sumSql('DRAWING')}  AS DRAWINGS,
      ${sumSql('TRANSFER', 'v.TO_ACCOUNT_ID')} AS TRANSFER_IN,
      ${sumSql('TRANSFER')} AS TRANSFER_OUT,
      ${sumSql('CAPITAL', 'v.ACCOUNT_ID', '@start')} AS CAPITAL_ALL,
      ${sumSql('DRAWING', 'v.ACCOUNT_ID', '@start')} AS DRAWINGS_ALL
    FROM ACCOUNT a WHERE a.ACTIVE = 1`, { from: date(from), to: date(to), start: date(start) });
  // NO "ORDER BY" on this statement: with a.* plus ten correlated sub-selects SQL Server Express picks a plan
  // that takes 15–50 seconds on even 11 vouchers (measured); the same query without ORDER BY takes 0.6 s.
  // The four rows are sorted here instead: company first, then partners by name.
  accounts.sort(byKindThenName);

  const partners = accounts.filter((a) => a.KIND === 'PARTNER');
  const { shares: periodShares, left: undistributed } = splitProfit(period.profit, partners);
  const { shares: allShares, left: undistributedAll } = splitProfit(cumulative.profit, partners);
  partners.forEach((a, i) => {
    a.PROFIT_SHARE = periodShares[i];                                  // this period's share
    a.PROFIT_SHARE_ALL = allShares[i];                                 // every share since the opening date
    a.SETTLE = round2(Number(a.COLLECTED) - Number(a.PAID) + Number(a.TRANSFER_IN) - Number(a.TRANSFER_OUT) - a.PROFIT_SHARE);
    a.OWN_BALANCE = round2(Number(a.OPENING_BAL) + a.PROFIT_SHARE_ALL + Number(a.CAPITAL_ALL) - Number(a.DRAWINGS_ALL));
  });
  const company = accounts.filter((a) => a.KIND === 'COMPANY');
  // The company account has no profit share, so whatever it collected in the period (net of what it paid and
  // transferred) is simply the partners' money still lying with the company: it "gives" that in the settlement.
  for (const a of company) a.SETTLE = round2(Number(a.COLLECTED) - Number(a.PAID) + Number(a.TRANSFER_IN) - Number(a.TRANSFER_OUT));
  const totalCash = round2(company.reduce((s, a) => s + Number(a.BALANCE), 0));
  const sharePct = round2(partners.reduce((s, a) => s + Number(a.SHARE_PCT), 0));
  const ownTotal = round2(partners.reduce((s, a) => s + a.OWN_BALANCE, 0));
  res.json({ success: true, from, to, settledUpTo, totals: { ...period, totalCash, sharePct, ownTotal, allTimeProfit: cumulative.profit, undistributed, undistributedAll }, company, partners });
}));

export default r;
