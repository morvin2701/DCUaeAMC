// One lead: details, follow-up history, log a new follow-up (which also updates stage + next date).
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Trash2, PhoneCall, UserPlus } from 'lucide-react';
import { leadsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { fmtDate, fmtMoney, label, toneOf, today, addDays } from '../utils/format.js';
import { Badge, Button, Card, ConfirmDialog, Field, PageHeader, Spinner } from '../components/ui/index.jsx';
import { LeadForm, LEAD_STATUSES } from './LeadsPage.jsx';
import CustomerForm from '../components/CustomerForm.jsx';

export default function LeadDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => leadsApi.get(id), [id]);
  const [editOpen, setEditOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fu = useForm({ fuDate: today(), notes: '', outcome: '', status: '', nextFollowUp: addDays(today(), 3) });

  if (loading) return <Spinner />;
  if (error) return <div className="card card-body text-danger">{error}</div>;
  const { lead, followups } = data;

  async function saveFollowup(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await leadsApi.addFollowup(lead.ID, { ...fu.values, status: fu.values.status || lead.STATUS });
      toast.success(r.message); fu.reset({ fuDate: today(), notes: '', outcome: '', status: '', nextFollowUp: addDays(today(), 3) }); reload();
    } catch (err) { toast.error(err); } finally { setBusy(false); }
  }
  async function removeFollowup(fid) {
    try { await leadsApi.removeFollowup(lead.ID, fid); reload(); } catch (err) { toast.error(err); }
  }
  async function remove() {
    setBusy(true);
    try { const r = await leadsApi.remove(lead.ID); toast.success(r.message); navigate('/leads'); } catch (err) { toast.error(err); setBusy(false); }
  }
  // Lead won → pre-fill a customer with the lead's details
  const asCustomer = { NAME: lead.COMPANY_NAME, CONTACT_PERSON: lead.CONTACT_PERSON, MOBILE: lead.MOBILE, EMAIL: lead.EMAIL, CITY: lead.CITY, COUNTRY: 'UAE', SOFTWARE_NAME: 'DataCare Jewellery ERP', SOFTWARE_VERSION: 'BASIC', SOFTWARE_AMOUNT: lead.EXPECTED_VALUE || '', AMC_AMOUNT: '', START_DATE: today(), STATUS: 'ACTIVE', NOTES: `From lead: ${lead.REQUIREMENT || ''}`.trim() };

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-12"><Link to="/leads" className="btn btn-ghost btn-icon"><ArrowLeft size={18} /></Link>{lead.COMPANY_NAME} <Badge tone={toneOf(lead.STATUS)}>{label(lead.STATUS)}</Badge></span>}
        subtitle={[lead.CONTACT_PERSON, lead.MOBILE, lead.EMAIL, lead.CITY].filter(Boolean).join(' · ')}
        actions={<>
          {lead.STATUS === 'WON' && <Button icon={UserPlus} onClick={() => setConvertOpen(true)}>Make customer</Button>}
          <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>
          <Button variant="ghost" icon={Trash2} onClick={() => setDelOpen(true)} />
        </>} />
      <div className="grid grid-3">
        <Card title="Lead details">
          <dl className="kv">
            <dt>Requirement</dt><dd>{lead.REQUIREMENT || '—'}</dd>
            <dt>Source</dt><dd>{lead.SOURCE || '—'}</dd>
            <dt>Expected value</dt><dd>{lead.EXPECTED_VALUE ? fmtMoney(lead.EXPECTED_VALUE) : '—'}</dd>
            <dt>Next follow-up</dt><dd className={lead.NEXT_FOLLOW_UP && lead.NEXT_FOLLOW_UP < today() ? 'text-danger' : ''}>{fmtDate(lead.NEXT_FOLLOW_UP)}</dd>
            <dt>Notes</dt><dd>{lead.NOTES || '—'}</dd>
            <dt>Added</dt><dd>{fmtDate(lead.CREATED_AT)}</dd>
          </dl>
        </Card>
        <Card className="span-2" title="Log a follow-up">
          <form onSubmit={saveFollowup} className="form-grid">
            <Field label="Date" required><input className="input" type="date" name="fuDate" value={fu.values.fuDate} onChange={fu.onChange} required /></Field>
            <Field label="Outcome"><input className="input" list="outcome-list" name="outcome" value={fu.values.outcome} onChange={fu.onChange} placeholder="Interested, Call back, Not reachable…" /><datalist id="outcome-list">{['Interested', 'Call back later', 'Not reachable', 'Demo scheduled', 'Quotation sent', 'Price too high', 'Deal closed'].map((o) => <option key={o} value={o} />)}</datalist></Field>
            <Field label="What was discussed" required className="full"><textarea className="textarea" name="notes" value={fu.values.notes} onChange={fu.onChange} rows={2} required /></Field>
            <Field label="Move stage to"><select className="select" name="status" value={fu.values.status} onChange={fu.onChange}><option value="">Keep: {label(lead.STATUS)}</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
            <Field label="Next follow-up" hint="Leave blank if no further call is needed"><input className="input" type="date" name="nextFollowUp" value={fu.values.nextFollowUp} onChange={fu.onChange} /></Field>
            <div className="full"><Button type="submit" icon={PhoneCall} loading={busy}>Save follow-up</Button></div>
          </form>
          <h3 className="mt-24 mb-16">History ({followups.length})</h3>
          {followups.length === 0 && <p className="text-muted">No follow-ups logged yet.</p>}
          <div className="timeline">
            {followups.map((f) => (
              <div key={f.ID} className="timeline-item">
                <div className="flex items-center gap-8 flex-wrap">
                  <span className="fw-600">{fmtDate(f.FU_DATE)}</span>
                  {f.OUTCOME && <Badge tone="info">{f.OUTCOME}</Badge>}
                  {f.NEXT_FOLLOW_UP && <span className="small text-muted">next: {fmtDate(f.NEXT_FOLLOW_UP)}</span>}
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => removeFollowup(f.ID)} style={{ marginLeft: 'auto' }} />
                </div>
                <p className="mt-8" style={{ whiteSpace: 'pre-wrap' }}>{f.NOTES}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <LeadForm open={editOpen} onClose={() => setEditOpen(false)} lead={lead} onSaved={reload} />
      <CustomerForm open={convertOpen} onClose={() => setConvertOpen(false)} customer={null} onSaved={(r) => r.id && navigate(`/customers/${r.id}`)} key={convertOpen ? 'c1' : 'c0'} />
      <ConfirmDialog open={delOpen} onClose={() => setDelOpen(false)} loading={busy} title="Delete lead?" message={`${lead.COMPANY_NAME} and its follow-up history will be removed.`} onConfirm={remove} />
    </>
  );
}
