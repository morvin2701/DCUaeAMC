// Lead management: prospects and their follow-up history.
import { Router } from 'express';
import { query, one, exec, begin, money, date } from '../config/db.js';
import { wrap, notFound } from '../utils/httpError.js';
import { text, amount, dateField, oneOf, idParam } from '../utils/validate.js';
import { today } from '../utils/dates.js';

const r = Router();
export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'DEMO', 'QUOTATION', 'WON', 'LOST'];

function readLead(body) {
  return {
    companyName: text(body, 'companyName', { required: true, max: 150, label: 'Company name' }),
    contactPerson: text(body, 'contactPerson', { max: 100 }),
    mobile: text(body, 'mobile', { max: 20 }),
    email: text(body, 'email', { max: 100 }),
    city: text(body, 'city', { max: 60 }),
    source: text(body, 'source', { max: 60 }),
    requirement: text(body, 'requirement', { max: 500 }),
    expectedValue: body.expectedValue == null || body.expectedValue === '' ? null : amount(body, 'expectedValue', { label: 'Expected value' }),
    status: oneOf(body, 'status', LEAD_STATUSES, { def: 'NEW' }),
    nextFollowUp: dateField(body, 'nextFollowUp'),
    notes: text(body, 'notes', { max: 1000 }),
  };
}

// GET /api/leads?status=&search=&open=1
r.get('/leads', wrap(async (req, res) => {
  const status = LEAD_STATUSES.includes(String(req.query.status || '').toUpperCase()) ? String(req.query.status).toUpperCase() : null;
  const open = req.query.open === '1' ? 1 : null; // only leads still being worked
  const search = `%${String(req.query.search || '').trim()}%`;
  const rows = await query(`SELECT l.*, (SELECT COUNT(*) FROM LEAD_FOLLOWUP f WHERE f.LEAD_ID = l.ID) AS FOLLOWUPS,
      (SELECT MAX(f.FU_DATE) FROM LEAD_FOLLOWUP f WHERE f.LEAD_ID = l.ID) AS LAST_FOLLOWUP
    FROM LEAD l
    WHERE (@status IS NULL OR l.STATUS = @status) AND (@open IS NULL OR l.STATUS NOT IN ('WON','LOST'))
      AND (@search = '%%' OR l.COMPANY_NAME LIKE @search OR l.CONTACT_PERSON LIKE @search OR l.MOBILE LIKE @search OR l.CITY LIKE @search)
    ORDER BY CASE WHEN l.STATUS IN ('WON','LOST') THEN 1 ELSE 0 END, l.NEXT_FOLLOW_UP, l.COMPANY_NAME`, { status, open, search });
  res.json({ success: true, rows });
}));

r.get('/leads/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const lead = await one('SELECT * FROM LEAD WHERE ID = @id', { id });
  if (!lead) throw notFound('Lead not found');
  const followups = await query('SELECT * FROM LEAD_FOLLOWUP WHERE LEAD_ID = @id ORDER BY FU_DATE DESC, ID DESC', { id });
  res.json({ success: true, lead, followups });
}));

r.post('/leads', wrap(async (req, res) => {
  const l = readLead(req.body);
  const row = await one(`INSERT INTO LEAD (COMPANY_NAME, CONTACT_PERSON, MOBILE, EMAIL, CITY, SOURCE, REQUIREMENT, EXPECTED_VALUE, STATUS, NEXT_FOLLOW_UP, NOTES)
    OUTPUT INSERTED.ID VALUES (@companyName, @contactPerson, @mobile, @email, @city, @source, @requirement, @expectedValue, @status, @nextFollowUp, @notes)`,
    { ...l, expectedValue: money(l.expectedValue), nextFollowUp: date(l.nextFollowUp) });
  res.status(201).json({ success: true, id: row.ID, message: 'Lead added.' });
}));

r.put('/leads/:id', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  if (!(await one('SELECT ID FROM LEAD WHERE ID = @id', { id }))) throw notFound('Lead not found');
  const l = readLead(req.body);
  await exec(`UPDATE LEAD SET COMPANY_NAME = @companyName, CONTACT_PERSON = @contactPerson, MOBILE = @mobile, EMAIL = @email, CITY = @city, SOURCE = @source,
      REQUIREMENT = @requirement, EXPECTED_VALUE = @expectedValue, STATUS = @status, NEXT_FOLLOW_UP = @nextFollowUp, NOTES = @notes, UPDATED_AT = SYSUTCDATETIME() WHERE ID = @id`,
    { ...l, id, expectedValue: money(l.expectedValue), nextFollowUp: date(l.nextFollowUp) });
  res.json({ success: true, message: 'Lead updated.' });
}));

r.delete('/leads/:id', wrap(async (req, res) => {
  if (!(await exec('DELETE FROM LEAD WHERE ID = @id', { id: idParam(req.params.id) }))) throw notFound('Lead not found');
  res.json({ success: true, message: 'Lead deleted.' });
}));

// POST /api/leads/:id/followups { fuDate, notes, outcome, nextFollowUp, status }
// Records the call AND moves the lead forward (new status + next follow-up date) in one go.
r.post('/leads/:id/followups', wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const lead = await one('SELECT * FROM LEAD WHERE ID = @id', { id });
  if (!lead) throw notFound('Lead not found');
  const f = {
    fuDate: dateField(req.body, 'fuDate') || today(),
    notes: text(req.body, 'notes', { required: true, max: 1000, label: 'Notes' }),
    outcome: text(req.body, 'outcome', { max: 60 }),
    nextFollowUp: dateField(req.body, 'nextFollowUp'),
    status: oneOf(req.body, 'status', LEAD_STATUSES, { def: lead.STATUS }),
  };
  const trx = await begin();
  try {
    await exec('INSERT INTO LEAD_FOLLOWUP (LEAD_ID, FU_DATE, NOTES, OUTCOME, NEXT_FOLLOW_UP) VALUES (@id, @fuDate, @notes, @outcome, @nextFollowUp)',
      { ...f, id, fuDate: date(f.fuDate), nextFollowUp: date(f.nextFollowUp) }, trx);
    await exec('UPDATE LEAD SET STATUS = @status, NEXT_FOLLOW_UP = @nextFollowUp, UPDATED_AT = SYSUTCDATETIME() WHERE ID = @id',
      { status: f.status, nextFollowUp: date(f.nextFollowUp), id }, trx);
    await trx.commit();
    res.status(201).json({ success: true, message: 'Follow-up saved.' });
  } catch (e) { await trx.rollback(); throw e; }
}));

r.delete('/leads/:id/followups/:fid', wrap(async (req, res) => {
  const n = await exec('DELETE FROM LEAD_FOLLOWUP WHERE ID = @fid AND LEAD_ID = @id', { fid: idParam(req.params.fid), id: idParam(req.params.id) });
  if (!n) throw notFound('Follow-up not found');
  res.json({ success: true, message: 'Follow-up removed.' });
}));

export default r;
