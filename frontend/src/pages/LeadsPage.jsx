// Lead list with stage filter; add a lead; open one to log follow-ups.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Target } from 'lucide-react';
import { leadsApi } from '../api/index.js';
import { useFetch } from '../hooks/useFetch.js';
import { useForm } from '../hooks/useForm.js';
import { useToast } from '../context/ToastContext.jsx';
import { fmtDate, fmtMoney, label, toneOf, today } from '../utils/format.js';
import { Badge, Button, Card, DataTable, EmptyState, Field, FormSection, Modal, PageHeader, Segmented } from '../components/ui/index.jsx';

export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'DEMO', 'QUOTATION', 'WON', 'LOST'];
const emptyLead = { companyName: '', contactPerson: '', mobile: '', email: '', city: '', source: '', requirement: '', expectedValue: '', status: 'NEW', nextFollowUp: today(), notes: '' };

/** Add / edit lead form — also used by the detail page */
export function LeadForm({ open, onClose, onSaved, lead }) {
  const toast = useToast();
  const f = useForm(lead ? {
    companyName: lead.COMPANY_NAME, contactPerson: lead.CONTACT_PERSON || '', mobile: lead.MOBILE || '', email: lead.EMAIL || '', city: lead.CITY || '', source: lead.SOURCE || '',
    requirement: lead.REQUIREMENT || '', expectedValue: lead.EXPECTED_VALUE ?? '', status: lead.STATUS, nextFollowUp: lead.NEXT_FOLLOW_UP || '', notes: lead.NOTES || '',
  } : emptyLead);
  const [saving, setSaving] = useState(false);
  const v = f.values;
  async function save(e) {
    e.preventDefault(); setSaving(true);
    try { const r = lead ? await leadsApi.update(lead.ID, v) : await leadsApi.create(v); toast.success(r.message); onSaved?.(r); onClose(); }
    catch (err) { toast.error(err); } finally { setSaving(false); }
  }
  return (
    <Modal open={open} onClose={onClose} size="wide" title={lead ? 'Edit lead' : 'New lead'} subtitle={lead ? lead.COMPANY_NAME : 'A prospect to follow up until they buy'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="lead-form" loading={saving}>{lead ? 'Save changes' : 'Add lead'}</Button></>}>
      <form id="lead-form" onSubmit={save} className="form-stack">
        <FormSection title="Contact" cols={3}>
          <Field label="Company / jeweller" required><input className="input" name="companyName" value={v.companyName} onChange={f.onChange} required autoFocus /></Field>
          <Field label="Contact person"><input className="input" name="contactPerson" value={v.contactPerson} onChange={f.onChange} /></Field>
          <Field label="Mobile"><input className="input" name="mobile" value={v.mobile} onChange={f.onChange} placeholder="05x xxx xxxx" /></Field>
          <Field label="Email"><input className="input" type="email" name="email" value={v.email} onChange={f.onChange} /></Field>
          <Field label="City"><input className="input" name="city" value={v.city} onChange={f.onChange} /></Field>
          <Field label="Source"><input className="input" list="src-list" name="source" value={v.source} onChange={f.onChange} placeholder="Reference, Walk-in, Instagram …" /><datalist id="src-list">{['Reference', 'Walk-in', 'Instagram', 'Website', 'Exhibition', 'Cold call'].map((s) => <option key={s} value={s} />)}</datalist></Field>
        </FormSection>
        <FormSection title="Opportunity" cols={3}>
          <Field label="Requirement" className="full"><input className="input" name="requirement" value={v.requirement} onChange={f.onChange} placeholder="What do they need?" /></Field>
          <Field label="Expected value (AED)"><input className="input" type="number" step="0.01" min="0" name="expectedValue" value={v.expectedValue} onChange={f.onChange} placeholder="0.00" /></Field>
          <Field label="Stage"><select className="select" name="status" value={v.status} onChange={f.onChange}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
          <Field label="Next follow-up"><input className="input" type="date" name="nextFollowUp" value={v.nextFollowUp} onChange={f.onChange} /></Field>
          <Field label="Notes" className="full"><input className="input" name="notes" value={v.notes} onChange={f.onChange} /></Field>
        </FormSection>
      </form>
    </Modal>
  );
}

export default function LeadsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('OPEN');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const params = status === 'OPEN' ? { open: 1, search } : status === 'ALL' ? { search } : { status, search };
  const { data, loading, reload } = useFetch(() => leadsApi.list(params), [status, search]);
  const rows = data?.rows || [];
  const t = today();

  return (
    <>
      <PageHeader title="Leads" subtitle="Prospects and their follow-ups" actions={<Button icon={Plus} onClick={() => setFormOpen(true)}>New lead</Button>} />
      <Card tight>
        <div className="toolbar" style={{ padding: '14px 18px 0' }}>
          <Segmented value={status} onChange={setStatus} options={[{ value: 'OPEN', label: 'Open' }, ...LEAD_STATUSES.map((s) => ({ value: s, label: label(s) })), { value: 'ALL', label: 'All' }]} />
          <div className="search" style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-light)' }} />
            <input className="input" style={{ paddingLeft: 32, width: '100%' }} placeholder="Search company, contact, mobile, city" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {!loading && rows.length === 0 && !search && status === 'OPEN'
          ? <EmptyState icon={Target} title="No open leads" text="Add a lead and schedule its first follow-up." action={<Button icon={Plus} onClick={() => setFormOpen(true)}>New lead</Button>} />
          : <DataTable loading={loading} rows={rows} onRowClick={(l) => navigate(`/leads/${l.ID}`)} emptyText="No leads match." columns={[
              { key: 'COMPANY_NAME', header: 'Lead', render: (l) => <><div className="fw-600">{l.COMPANY_NAME}</div><div className="small text-muted">{[l.CONTACT_PERSON, l.MOBILE, l.CITY].filter(Boolean).join(' · ')}</div></> },
              { key: 'REQUIREMENT', header: 'Requirement', render: (l) => <span className="truncate" style={{ display: 'block', maxWidth: 260 }}>{l.REQUIREMENT || '—'}</span> },
              { key: 'SOURCE', header: 'Source' },
              { key: 'EXPECTED_VALUE', header: 'Value', num: true, render: (l) => l.EXPECTED_VALUE ? fmtMoney(l.EXPECTED_VALUE) : '—' },
              { key: 'STATUS', header: 'Stage', render: (l) => <Badge tone={toneOf(l.STATUS)}>{label(l.STATUS)}</Badge> },
              { key: 'NEXT_FOLLOW_UP', header: 'Next follow-up', render: (l) => l.NEXT_FOLLOW_UP && !['WON', 'LOST'].includes(l.STATUS)
                  ? <span className={l.NEXT_FOLLOW_UP < t ? 'text-danger fw-600' : l.NEXT_FOLLOW_UP === t ? 'text-warning fw-600' : ''}>{fmtDate(l.NEXT_FOLLOW_UP)}{l.NEXT_FOLLOW_UP < t ? ' (overdue)' : l.NEXT_FOLLOW_UP === t ? ' (today)' : ''}</span> : '—' },
              { key: 'FOLLOWUPS', header: 'Calls', render: (l) => <>{l.FOLLOWUPS}<div className="small text-muted">{l.LAST_FOLLOWUP ? `last ${fmtDate(l.LAST_FOLLOWUP)}` : 'none yet'}</div></> },
            ]} />}
      </Card>
      <LeadForm open={formOpen} onClose={() => setFormOpen(false)} onSaved={(r) => { reload(); if (r.id) navigate(`/leads/${r.id}`); }} />
    </>
  );
}
