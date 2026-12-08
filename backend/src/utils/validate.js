// Small input-cleaning helpers used by every route before data reaches SQL.
import { badRequest } from './httpError.js';
import { isDate } from './dates.js';

/** Trimmed string or null; throws when required and empty. */
export function text(body, field, { required = false, max = 500, label } = {}) {
  const v = body[field] == null ? '' : String(body[field]).trim();
  if (!v) {
    if (required) throw badRequest(`${label || field} is required.`);
    return null;
  }
  return v.slice(0, max);
}

/** Number (>= min) or default; throws on junk. */
export function amount(body, field, { required = false, min = 0, def = 0, label } = {}) {
  const raw = body[field];
  if (raw == null || raw === '') {
    if (required) throw badRequest(`${label || field} is required.`);
    return def;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) throw badRequest(`${label || field} must be a number.`);
  if (n < min) throw badRequest(`${label || field} must be at least ${min}.`);
  return Math.round(n * 100) / 100;
}

/** YYYY-MM-DD or null; throws when required or badly formatted. */
export function dateField(body, field, { required = false, label } = {}) {
  const v = body[field];
  if (v == null || v === '') {
    if (required) throw badRequest(`${label || field} is required.`);
    return null;
  }
  const s = String(v).slice(0, 10);
  if (!isDate(s)) throw badRequest(`${label || field} must be a date (YYYY-MM-DD).`);
  return s;
}

/** One of the allowed values (case-insensitive), or the default. */
export function oneOf(body, field, allowed, { def = null, required = false, label } = {}) {
  const v = body[field] == null || body[field] === '' ? null : String(body[field]).toUpperCase();
  if (!v) {
    if (required) throw badRequest(`${label || field} is required.`);
    return def;
  }
  if (!allowed.includes(v)) throw badRequest(`${label || field} must be one of ${allowed.join(', ')}.`);
  return v;
}

/** Positive integer id from a route param, else 404-style bad request. */
export function idParam(value, label = 'id') {
  const n = parseInt(value, 10);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid ${label}.`);
  return n;
}
