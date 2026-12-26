// Party master: customers, their contract period, charges (invoices) and AMC renewals.
import { Router } from 'express';
import { query, one, exec, begin, money, date, int } from '../config/db.js';
import { wrap, badRequest, notFound } from '../utils/httpError.js';
import { text, amount, dateField, oneOf, idParam } from '../utils/validate.js';
import { contractEnd, today, addDays } from '../utils/dates.js';
import { CUSTOMER_TOTALS_SQL, withOutstanding, nextVoucherNo } from '../services/ledger.js';

const r = Router();

/** Clean the fields of the customer form. Shared by create and update. */
function readCustomer(body) {
  const c = {
    name: text(body, 'name', { required: true, max: 150, label: 'Customer name' }),
    hdd: (text(body, 'hdd', { max: 20, label: 'HDD code' }) || '').toUpperCase().replace(/\s+/g, '') || null, // unique installation code, e.g. DC0001WBST
    contactPerson: text(body, 'contactPerson', { max: 100 }),
    mobile: text(body, 'mobile', { max: 20 }),
    email: text(body, 'email', { max: 100 }),
    address: text(body, 'address', { max: 300 }),
    city: text(body, 'city', { max: 60 }),
    country: text(body, 'country', { max: 60 }) || 'UAE',
    softwareName: text(body, 'softwareName', { max: 100 }),
    softwareVersion: text(body, 'softwareVersion', { max: 50 }),
    serverDetails: text(body, 'serverDetails', { max: 500 }),
    softwareAmount: amount(body, 'softwareAmount', { label: 'Software amount' }),
    amcAmount: amount(body, 'amcAmount', { label: 'AMC amount' }),
    startDate: dateField(body, 'startDate', { label: 'Start date' }),
    status: oneOf(body, 'status', ['ACTIVE', 'INACTIVE'], { def: 'ACTIVE' }),
    notes: text(body, 'notes', { max: 1000 }),
  };
  // End date is never typed by hand: start + 1 year − 1 day (1 Jan 2026 → 31 Dec 2026)
  c.endDate = c.startDate ? contractEnd(c.startDate) : null;
  return c;
}

const SELECT = `SELECT c.*, ${CUSTOMER_TOTALS_SQL} FROM CUSTOMER c`;

/** The HDD code must be unique: refuse one that another customer already carries. */
async function assertHddFree(hdd, exceptId = 0) {
  if (!hdd) return;
  const other = await one('SELECT ID, NAME FROM CUSTOMER WHERE HDD = @hdd AND ID <> @id', { hdd, id: exceptId });
  if (other) throw badRequest(`HDD code ${hdd} already belongs to ${other.NAME}.`);
}

// GET /api/customers?search=&status=ACTIVE
r.get('/customers', wrap(async (req, res) => {
  const search = `%${String(req.query.search || '').trim()}%`;
  const status = ['ACTIVE', 'INACTIVE'].includes(String(req.query.status || '').toUpperCase()) ? String(req.query.status).toUpperCase() : null;
  const rows = await query(`${SELECT}
    WHERE (@search = '%%' OR c.NAME LIKE @search OR c.HDD LIKE @search OR c.CONTACT_PERSON LIKE @search OR c.MOBILE LIKE @search OR c.EMAIL LIKE @search OR c.CITY LIKE @search OR c.SOFTWARE_VERSION LIKE @search)
      AND (@status IS NULL OR c.STATUS = @status)`, { search, status });
  // Sorted here, not with ORDER BY: on this SQL Server, c.* plus the per-customer sub-selects plus an ORDER BY
  // produced a plan that took seconds (the partner hisab query with the same shape took 15–50 s).
  // HDD code order: DC0001…, DC0002… by the number inside the code; customers without a code come last, by name.
  rows.sort(byHddNumber);
  res.json({ success: true, rows: rows.map(withOutstanding) });
}));

const hddNumber = (hdd) => { const m = /\d+/.exec(hdd || ''); return m ? parseInt(m[0], 10) : Number.POSITIVE_INFINITY; };
function byHddNumber(x, y) {
  if (!x.HDD !== !y.HDD) return x.HDD ? -1 : 1;
  return hddNumber(x.HDD) - hddNumber(y.HDD) || String(x.HDD || '').localeCompare(String(y.HDD || '')) || String(x.NAME).localeCompare(String(y.NAME));
}

// GET /api/customers/:id — the full picture: details, invoices, receipts, EMI plans
r.get('/customers/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const customer = withOutstanding(await one(`${SELECT} WHERE c.ID = @id`, { id }));
  if (!customer) throw notFound('Customer not found');
  const [invoices, receipts, plans, installments] = await Promise.all([
    query('SELECT * FROM INVOICE WHERE CUSTOMER_ID = @id ORDER BY INV_DATE DESC, ID DESC', { id }),
    query(`SELECT v.*, a.NAME AS ACCOUNT_NAME, i.SEQ_NO AS INSTALLMENT_SEQ
           FROM VOUCHER v JOIN ACCOUNT a ON a.ID = v.ACCOUNT_ID LEFT JOIN EMI_INSTALLMENT i ON i.ID = v.INSTALLMENT_ID
           WHERE v.CUSTOMER_ID = @id AND v.VCH_TYPE = 'RECEIPT' ORDER BY v.VCH_DATE DESC, v.ID DESC`, { id }),
    query('SELECT * FROM EMI_PLAN WHERE CUSTOMER_ID = @id ORDER BY ID DESC', { id }),
    query('SELECT * FROM EMI_INSTALLMENT WHERE CUSTOMER_ID = @id ORDER BY PLAN_ID, SEQ_NO', { id }),
  ]);
  for (const p of plans) p.installments = installments.filter((i) => i.PLAN_ID === p.ID);
  res.json({ success: true, customer, invoices, receipts, plans });
}));

// POST /api/customers — creates the customer, its SOFTWARE invoice and (optionally) the receipt taken at installation
r.post('/customers', wrap(async (req, res) => {
  const c = readCustomer(req.body);
  // Payment at installation (optional): FULL = whole software amount paid, PART = an advance, NONE = nothing yet.
  // Whatever was received is saved as a normal RECEIPT voucher so outstanding = invoice − receipts works as usual.
  const paymentType = oneOf(req.body, 'paymentType', ['NONE', 'FULL', 'PART'], { def: 'NONE' });
  let paid = 0;
  if (paymentType === 'FULL') {
    if (!(c.softwareAmount > 0)) throw badRequest('Enter the software amount before marking it fully paid.');
    paid = c.softwareAmount;
  } else if (paymentType === 'PART') {
    paid = amount(req.body, 'paymentAmount', { required: true, min: 0.01, label: 'Advance amount' });
    if (c.softwareAmount > 0 && paid >= c.softwareAmount) throw badRequest('Advance is the full amount — choose "Full payment" instead.');
  }
  const paymentAccountId = paid > 0 ? int(req.body.paymentAccountId).value : null;
  if (paid > 0 && !paymentAccountId) throw badRequest('Choose who received the payment.');
  const paymentDate = dateField(req.body, 'paymentDate') || c.startDate || today();
  const paymentMode = oneOf(req.body, 'paymentMode', ['CASH', 'BANK', 'CHEQUE', 'ONLINE', 'OTHER'], { def: 'CASH' });

  await assertHddFree(c.hdd);
  const trx = await begin();
  try {
    const row = await one(`INSERT INTO CUSTOMER (NAME, HDD, CONTACT_PERSON, MOBILE, EMAIL, ADDRESS, CITY, COUNTRY, SOFTWARE_NAME, SOFTWARE_VERSION, SERVER_DETAILS,
        SOFTWARE_AMOUNT, AMC_AMOUNT, START_DATE, END_DATE, STATUS, NOTES)
      OUTPUT INSERTED.ID
      VALUES (@name, @hdd, @contactPerson, @mobile, @email, @address, @city, @country, @softwareName, @softwareVersion, @serverDetails,
        @softwareAmount, @amcAmount, @startDate, @endDate, @status, @notes)`,
      { ...c, softwareAmount: money(c.softwareAmount), amcAmount: money(c.amcAmount), startDate: date(c.startDate), endDate: date(c.endDate) }, trx);
    const id = row.ID;
    if (c.softwareAmount > 0) {
      await exec(`INSERT INTO INVOICE (CUSTOMER_ID, INV_DATE, INV_TYPE, DESCRIPTION, AMOUNT) VALUES (@id, @d, 'SOFTWARE', @desc, @amt)`,
        { id, d: date(c.startDate || today()), desc: `Software installation${c.softwareVersion ? ` (${c.softwareVersion})` : ''}`, amt: money(c.softwareAmount) }, trx);
    }
    if (paid > 0) {
      const full = paymentType === 'FULL';
      await exec(`INSERT INTO VOUCHER (VCH_NO, VCH_DATE, VCH_TYPE, AMOUNT, ACCOUNT_ID, CUSTOMER_ID, CATEGORY, PAY_MODE, NARRATION)
        VALUES (@no, @d, 'RECEIPT', @amt, @acc, @id, @cat, @mode, @narration)`,
        { no: await nextVoucherNo(trx), d: date(paymentDate), amt: money(paid), acc: paymentAccountId, id, mode: paymentMode,
          cat: full ? 'Software' : 'Advance', narration: full ? 'Full payment received at installation' : 'Advance received at installation' }, trx);
    }
    await trx.commit();
    res.status(201).json({ success: true, id, message: 'Customer created.' });
  } catch (e) { await trx.rollback(); throw e; }
}));

// PUT /api/customers/:id — edit details; the SOFTWARE invoice follows the software amount
r.put('/customers/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  if (!(await one('SELECT ID FROM CUSTOMER WHERE ID = @id', { id }))) throw notFound('Customer not found');
  const c = readCustomer(req.body);
  await assertHddFree(c.hdd, id);
  const trx = await begin();
  try {
    await exec(`UPDATE CUSTOMER SET NAME = @name, HDD = @hdd, CONTACT_PERSON = @contactPerson, MOBILE = @mobile, EMAIL = @email, ADDRESS = @address, CITY = @city, COUNTRY = @country,
        SOFTWARE_NAME = @softwareName, SOFTWARE_VERSION = @softwareVersion, SERVER_DETAILS = @serverDetails, SOFTWARE_AMOUNT = @softwareAmount, AMC_AMOUNT = @amcAmount,
        START_DATE = @startDate, END_DATE = @endDate, STATUS = @status, NOTES = @notes, UPDATED_AT = SYSUTCDATETIME() WHERE ID = @id`,
      { ...c, id, softwareAmount: money(c.softwareAmount), amcAmount: money(c.amcAmount), startDate: date(c.startDate), endDate: date(c.endDate) }, trx);
    // keep the software invoice equal to the software price
    const inv = await one("SELECT ID FROM INVOICE WHERE CUSTOMER_ID = @id AND INV_TYPE = 'SOFTWARE'", { id }, trx);
    if (inv) {
      if (c.softwareAmount > 0) await exec('UPDATE INVOICE SET AMOUNT = @amt WHERE ID = @iid', { amt: money(c.softwareAmount), iid: inv.ID }, trx);
      else await exec('DELETE FROM INVOICE WHERE ID = @iid', { iid: inv.ID }, trx);
    } else if (c.softwareAmount > 0) {
      await exec(`INSERT INTO INVOICE (CUSTOMER_ID, INV_DATE, INV_TYPE, DESCRIPTION, AMOUNT) VALUES (@id, @d, 'SOFTWARE', 'Software installation', @amt)`,
        { id, d: date(c.startDate || today()), amt: money(c.softwareAmount) }, trx);
    }
    await trx.commit();
    res.json({ success: true, message: 'Customer updated.' });
  } catch (e) { await trx.rollback(); throw e; }
}));

// DELETE /api/customers/:id — refused while receipts exist (delete those vouchers first)
r.delete('/customers/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const used = await one('SELECT COUNT(*) AS N FROM VOUCHER WHERE CUSTOMER_ID = @id', { id });
  if (used.N > 0) throw badRequest(`This customer has ${used.N} voucher(s). Delete those first, or mark the customer INACTIVE instead.`);
  const n = await exec('DELETE FROM CUSTOMER WHERE ID = @id', { id }); // invoices + EMI plans cascade
  if (!n) throw notFound('Customer not found');
  res.json({ success: true, message: 'Customer deleted.' });
}));

// POST /api/customers/:id/renew { amount?, startDate? } — new AMC year: adds an AMC invoice and moves the period forward
r.post('/customers/:id/renew', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const c = await one('SELECT * FROM CUSTOMER WHERE ID = @id', { id });
  if (!c) throw notFound('Customer not found');
  const amt = req.body.amount == null || req.body.amount === '' ? Number(c.AMC_AMOUNT) : amount(req.body, 'amount', { label: 'AMC amount' });
  // new period starts the day after the old one ends (or today if no period was set)
  const start = dateField(req.body, 'startDate') || (c.END_DATE ? addDays(c.END_DATE, 1) : today());
  const end = contractEnd(start);
  const trx = await begin();
  try {
    if (amt > 0) {
      await exec(`INSERT INTO INVOICE (CUSTOMER_ID, INV_DATE, INV_TYPE, DESCRIPTION, AMOUNT) VALUES (@id, @d, 'AMC', @desc, @amt)`,
        { id, d: date(start), desc: `AMC ${start} to ${end}`, amt: money(amt) }, trx);
    }
    await exec('UPDATE CUSTOMER SET START_DATE = @s, END_DATE = @e, AMC_AMOUNT = @amt, STATUS = \'ACTIVE\', UPDATED_AT = SYSUTCDATETIME() WHERE ID = @id',
      { s: date(start), e: date(end), amt: money(amt), id }, trx);
    await trx.commit();
    res.json({ success: true, message: `AMC renewed: ${start} to ${end}.`, startDate: start, endDate: end });
  } catch (e) { await trx.rollback(); throw e; }
}));

export default r;
