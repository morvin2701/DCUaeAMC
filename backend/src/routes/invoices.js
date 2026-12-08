// Extra charges on a customer (AMC or OTHER). The SOFTWARE invoice is managed by the customer form.
import { Router } from 'express';
import { one, exec, money, date } from '../config/db.js';
import { wrap, badRequest, notFound } from '../utils/httpError.js';
import { text, amount, dateField, oneOf, idParam } from '../utils/validate.js';
import { today } from '../utils/dates.js';

const r = Router();

function readInvoice(body) {
  return {
    invDate: dateField(body, 'invDate') || today(),
    invType: oneOf(body, 'invType', ['AMC', 'OTHER'], { def: 'OTHER' }),
    description: text(body, 'description', { max: 300 }),
    amount: amount(body, 'amount', { required: true, min: 0.01, label: 'Amount' }),
  };
}

// POST /api/invoices { customerId, invDate, invType, description, amount }
r.post('/invoices', wrap(async (req, res) => {
  const customerId = idParam(req.body.customerId, 'customer');
  if (!(await one('SELECT ID FROM CUSTOMER WHERE ID = @id', { id: customerId }))) throw notFound('Customer not found');
  const i = readInvoice(req.body);
  await exec('INSERT INTO INVOICE (CUSTOMER_ID, INV_DATE, INV_TYPE, DESCRIPTION, AMOUNT) VALUES (@c, @d, @t, @desc, @amt)',
    { c: customerId, d: date(i.invDate), t: i.invType, desc: i.description, amt: money(i.amount) });
  res.status(201).json({ success: true, message: 'Charge added.' });
}));

r.put('/invoices/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const cur = await one('SELECT * FROM INVOICE WHERE ID = @id', { id });
  if (!cur) throw notFound('Invoice not found');
  if (cur.INV_TYPE === 'SOFTWARE') throw badRequest('Change the software amount in the customer form instead.');
  const i = readInvoice(req.body);
  await exec('UPDATE INVOICE SET INV_DATE = @d, INV_TYPE = @t, DESCRIPTION = @desc, AMOUNT = @amt WHERE ID = @id',
    { d: date(i.invDate), t: i.invType, desc: i.description, amt: money(i.amount), id });
  res.json({ success: true, message: 'Charge updated.' });
}));

r.delete('/invoices/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const cur = await one('SELECT * FROM INVOICE WHERE ID = @id', { id });
  if (!cur) throw notFound('Invoice not found');
  if (cur.INV_TYPE === 'SOFTWARE') throw badRequest('The software invoice follows the customer form; set the software amount to 0 there.');
  await exec('DELETE FROM INVOICE WHERE ID = @id', { id });
  res.json({ success: true, message: 'Charge removed.' });
}));

export default r;
