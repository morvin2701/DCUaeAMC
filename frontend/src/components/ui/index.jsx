// Reusable building blocks. Every page is made from these, which keeps the look consistent.
import { useEffect } from 'react';
import { X, Inbox, Loader2 } from 'lucide-react';

/** <Button variant="primary|secondary|danger|ghost|success" size="sm" loading icon={Plus}>Save</Button> */
export function Button({ variant = 'primary', size, loading, icon: Icon, children, className = '', type = 'button', ...rest }) {
  return (
    <button type={type} className={`btn btn-${variant} ${size === 'sm' ? 'btn-sm' : ''} ${!children ? 'btn-icon' : ''} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Loader2 className="spin" style={{ animation: 'spin .7s linear infinite' }} /> : Icon ? <Icon /> : null}
      {children}
    </button>
  );
}

/** Card with optional header: <Card title="Invoices" actions={<Button/>}>…</Card> */
export function Card({ title, actions, children, tight, className = '', style }) {
  return (
    <div className={`card ${className}`} style={style}>
      {(title || actions) && (
        <div className="card-header">
          {typeof title === 'string' ? <h3>{title}</h3> : title}
          {actions && <div className="flex gap-8">{actions}</div>}
        </div>
      )}
      <div className={`card-body ${tight ? 'tight' : ''}`}>{children}</div>
    </div>
  );
}

/** Page title row with optional subtitle and action buttons */
export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** Coloured KPI tile */
export function StatCard({ label, value, hint, icon: Icon, tone = 'primary' }) {
  return (
    <div className="card stat-card">
      {Icon && <div className={`stat-icon ${tone}`}><Icon /></div>}
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}

/** <Badge tone="success">Paid</Badge> */
export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/** Label + input wrapper. <Field label="Name" required error={err}><input className="input" …/></Field> */
export function Field({ label, required, hint, error, children, className = '' }) {
  return (
    <div className={`field ${className}`}>
      {label && <label>{label}{required && <span className="req">*</span>}</label>}
      {children}
      {hint && !error && <div className="hint">{hint}</div>}
      {error && <div className="error">{error}</div>}
    </div>
  );
}

/**
 * Generic table.
 *   columns: [{ key, header, render?(row), num?, width?, className? }]
 *   rows:    array of objects; rowKey: property used as React key (default ID)
 */
export function DataTable({ columns, rows, rowKey = 'ID', loading, emptyText = 'Nothing here yet.', onRowClick, footer }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>{columns.map((c) => <th key={c.key} className={c.num ? 'num' : ''} style={{ width: c.width }}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={columns.length}><div className="spinner" /></td></tr>}
          {!loading && rows?.length === 0 && <tr><td colSpan={columns.length} className="table-empty">{emptyText}</td></tr>}
          {!loading && rows?.map((row) => (
            <tr key={row[rowKey]} className={onRowClick ? 'clickable' : ''} onClick={onRowClick ? () => onRowClick(row) : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={`${c.num ? 'num' : ''} ${c.className || ''}`}>{c.render ? c.render(row) : row[c.key] ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && !loading && rows?.length > 0 && <tfoot>{footer}</tfoot>}
      </table>
    </div>
  );
}

/** Centered dialog. Closes on Escape or the X button.
 *  <Modal open title subtitle onClose footer size="wide|narrow" plain>…</Modal>
 *  By default the body has a grey background so <FormSection> cards stand out; `plain` keeps it white. */
export function Modal({ open, title, subtitle, onClose, children, footer, size, plain }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${size || ''}`} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div><h2>{title}</h2>{subtitle && <div className="modal-sub">{subtitle}</div>}</div>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className={`modal-body ${plain ? 'plain' : ''}`}>{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

/** A titled group of fields inside a form. <FormSection title="Contact" description="…" cols={3}>fields</FormSection> */
export function FormSection({ title, description, cols = 2, children }) {
  return (
    <section className="form-section">
      {(title || description) && <div className="form-section-head"><h4>{title}</h4>{description && <span>{description}</span>}</div>}
      <div className={`form-grid ${cols === 3 ? 'cols-3' : cols === 4 ? 'cols-4' : ''}`}>{children}</div>
    </section>
  );
}

/** "Are you sure?" dialog. <ConfirmDialog open title message onConfirm onClose danger /> */
export function ConfirmDialog({ open, title = 'Please confirm', message, confirmText = 'Delete', onConfirm, onClose, loading }) {
  return (
    <Modal open={open} title={title} onClose={onClose} size="narrow" plain
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={loading} onClick={onConfirm}>{confirmText}</Button></>}>
      <p>{message}</p>
    </Modal>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, text, action }) {
  return (
    <div className="empty-state">
      <Icon />
      <h3>{title}</h3>
      {text && <p className="mt-8">{text}</p>}
      {action && <div className="mt-16">{action}</div>}
    </div>
  );
}

export function Spinner() { return <div className="spinner" />; }

/** Money cell: green for positive, red for negative when `signed` */
export function Money({ value, signed }) {
  const n = Number(value) || 0;
  const cls = signed ? (n > 0 ? 'amount-pos' : n < 0 ? 'amount-neg' : '') : '';
  return <span className={`mono ${cls}`}>{new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}</span>;
}

/** Row of buttons acting like tabs: <Segmented value options={[{value,label}]} onChange /> */
export function Segmented({ value, options, onChange }) {
  return (
    <div className="segmented">
      {options.map((o) => <button key={o.value} type="button" className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

export function Tabs({ value, options, onChange }) {
  return (
    <div className="tabs">
      {options.map((o) => <button key={o.value} type="button" className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>{o.label}{o.count != null ? ` (${o.count})` : ''}</button>)}
    </div>
  );
}
