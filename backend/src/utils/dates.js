// Date helpers. Every date in the system is a plain "YYYY-MM-DD" string; the maths is
// done in UTC so a timezone can never shift a day.

const pad = (n) => String(n).padStart(2, '0');

/** Today as YYYY-MM-DD in the server's local time zone (UAE). */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Same day N months later; clamps to the month end (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(dateStr, months) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

/** Contract end date: one year minus one day. 2026-01-01 → 2026-12-31. */
export const contractEnd = (startDate) => addDays(addMonths(startDate, 12), -1);

/** Whole days from today to a date (negative = already past). */
export function daysUntil(dateStr) {
  const a = new Date(`${today()}T00:00:00Z`);
  const b = new Date(`${dateStr}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}
