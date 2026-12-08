// Last middleware in the chain: every thrown error becomes a clean JSON answer.
import { env } from '../config/env.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Route not found' });
}

/** The SQL Server error number, wherever the mssql driver put it. */
function sqlErrorNumber(err) {
  for (const e of [err, err?.originalError, err?.originalError?.info]) {
    const n = Number(e?.number);
    if (n > 0) return n;
  }
  return 0;
}

export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Server error';
  let code = err.code;

  // Translate the common SQL Server errors into something a user understands
  if (!err.status) {
    const n = sqlErrorNumber(err);
    if (n === 2627 || n === 2601) { status = 409; code = 'DUPLICATE'; message = 'A record with the same value already exists.'; }
    else if (n === 547) { status = 409; code = 'IN_USE'; message = 'This record is used by other entries and cannot be removed.'; }
    else if (n === 208) { status = 503; code = 'SCHEMA_MISSING'; message = 'A database table is missing — run `npm run db:apply` in backend.'; }
  }

  if (status >= 500) console.error('[error]', err);
  res.status(status).json({
    success: false,
    code: code || (status >= 500 ? 'SERVER_ERROR' : 'ERROR'),
    // In production hide internal messages for unexpected errors
    message: status >= 500 && env.isProd && !code ? 'Server error' : String(message).slice(0, 400),
  });
}
