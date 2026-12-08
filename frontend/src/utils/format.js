// Display helpers: money, dates, labels. Used by every page.

const aed = new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 12345.5 → "12,345.50" (add "AED" yourself where needed) */
export const fmtMoney = (n) => aed.format(Number(n) || 0);
/** Compact for stat cards: 12345.5 → "AED 12,345.50" */
export const fmtAED = (n) => `AED ${fmtMoney(n)}`;

/** "2026-01-31" → "31 Jan 2026" */
export function fmtDate(value) {
  if (!value) return '—';
  const s = String(value).slice(0, 10);
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return s;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d).padStart(2, '0')} ${months[m - 1]} ${y}`;
}

/** Today as YYYY-MM-DD (local time) for date inputs */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function addMonths(dateStr, months) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
/** Contract end shown live in the customer form: start + 1 year − 1 day */
export const contractEnd = (start) => (start ? addDays(addMonths(start, 12), -1) : '');

/** "Days left" text for a date: "in 5 days" / "today" / "3 days ago" */
export function relativeDays(days) {
  if (days == null) return '';
  if (days === 0) return 'today';
  if (days > 0) return `in ${days} day${days === 1 ? '' : 's'}`;
  return `${-days} day${days === -1 ? '' : 's'} ago`;
}

/** Readable labels for the codes stored in the database */
export const LABELS = {
  RECEIPT: 'Receipt (Income)', PAYMENT: 'Payment (Expense)', TRANSFER: 'Transfer', CAPITAL: 'Capital In', DRAWING: 'Drawing',
  CASH: 'Cash', BANK: 'Bank', CHEQUE: 'Cheque', ONLINE: 'Online', OTHER: 'Other',
  NEW: 'New', CONTACTED: 'Contacted', FOLLOW_UP: 'Follow-up', DEMO: 'Demo', QUOTATION: 'Quotation', WON: 'Won', LOST: 'Lost',
  PENDING: 'Pending', PARTIAL: 'Partial', PAID: 'Paid', ACTIVE: 'Active', INACTIVE: 'Inactive',
  SOFTWARE: 'Software', AMC: 'AMC', COMPANY: 'Company', PARTNER: 'Partner',
};
export const label = (code) => LABELS[code] || code || '—';

/** Badge colour for a status code */
export const toneOf = (code) => ({
  RECEIPT: 'success', PAYMENT: 'danger', TRANSFER: 'info', CAPITAL: 'primary', DRAWING: 'warning',
  PAID: 'success', PARTIAL: 'warning', PENDING: 'neutral', ACTIVE: 'success', INACTIVE: 'neutral',
  NEW: 'info', CONTACTED: 'primary', FOLLOW_UP: 'warning', DEMO: 'primary', QUOTATION: 'warning', WON: 'success', LOST: 'danger',
  SOFTWARE: 'primary', AMC: 'info', OTHER: 'neutral',
}[code] || 'neutral');

export const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
