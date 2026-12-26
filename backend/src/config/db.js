// SQL Server connection, same approach as the DXB ERP backend:
// one cached connection pool (mssql), parameters passed as @name, retry on network blips.
//
// Usage in a route:
//   const rows = await query('SELECT * FROM CUSTOMER WHERE ID = @id', { id: 5 });
//   const row  = await one('SELECT * FROM CUSTOMER WHERE ID = @id', { id: 5 });
//   await exec('DELETE FROM CUSTOMER WHERE ID = @id', { id: 5 });
//   const t = await begin(); try { await query('…', {…}, t); await t.commit(); } catch (e) { await t.rollback(); throw e; }
import sql from 'mssql';
import { env } from './env.js';

/** Login part of the config: SQL login (user/password) or Windows login (NTLM). */
function authConfig() {
  const { user, password, auth, domain } = env.db;
  if (auth === 'ntlm') return { authentication: { type: 'ntlm', options: { domain, userName: user, password } } };
  return { user, password };
}

const config = {
  server: env.db.server,
  port: env.db.port,
  database: env.db.database,
  ...authConfig(),
  // Timeouts are short on purpose. On Vercel the API runs as a serverless function: a function instance that
  // was frozen between requests often comes back with a dead socket to SQL Server. With the old 20 s connect /
  // 60 s request timeouts one such socket made a page take 20–25 s. Now a dead connection is given up in a few
  // seconds, the pool is thrown away and the retry below opens a fresh one.
  options: { encrypt: false, trustServerCertificate: true, connectTimeout: 6000, requestTimeout: 15000, useUTC: true },
  // Few idle connections, closed after one minute: a frozen function cannot keep them alive anyway.
  pool: { max: 5, min: 0, idleTimeoutMillis: 60000 },
};

let poolPromise = null;
/** The shared pool. Created on first use, reused afterwards; recreated if connecting failed. */
export function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(config).connect().catch((e) => { poolPromise = null; throw e; });
  }
  return poolPromise;
}

/** Drop the current pool so the next call connects afresh (used after a network error). */
async function resetPool() {
  const p = poolPromise;
  poolPromise = null;
  if (p) { try { (await p).close(); } catch { /* already dead */ } }
}

const TRANSIENT = ['ECONNRESET', 'ETIMEDOUT', 'ETIMEOUT', 'ESOCKET', 'ECONNCLOSED', 'ENOTOPEN', 'EPIPE'];
const isTransient = (e) => TRANSIENT.includes(e?.code || e?.originalError?.code) || /timeout|closed|socket/i.test(e?.message || '');

/** Run fn up to 3 times when the failure is a network blip; a fresh pool is used for each retry. */
async function withRetry(fn) {
  let last;
  for (let i = 1; i <= 3; i++) {
    try { return await fn(); }
    catch (e) {
      last = e;
      if (!isTransient(e) || i === 3) throw e;
      await resetPool();
      await new Promise((r) => setTimeout(r, 200 * i));
    }
  }
  throw last;
}

/* ---- parameter helpers: wrap a value so the driver gets the exact SQL type ---- */
export const money = (v) => ({ type: sql.Decimal(18, 2), value: v == null || v === '' ? null : Number(v) });
export const date = (v) => ({ type: sql.Date, value: v ? String(v).slice(0, 10) : null });
export const int = (v) => ({ type: sql.Int, value: v == null || v === '' ? null : parseInt(v, 10) });
export const str = (v, max = sql.MAX) => ({ type: sql.NVarChar(max), value: v == null || v === '' ? null : String(v) });

/** Attach { name: value } params to a request. Plain strings/numbers are type-guessed by the driver. */
function bind(request, params = {}) {
  for (const [name, p] of Object.entries(params)) {
    if (p && typeof p === 'object' && 'type' in p && 'value' in p) request.input(name, p.type, p.value);
    else request.input(name, p === undefined ? null : p);
  }
  return request;
}

/**
 * DATE columns come back from the driver as JS Date objects at UTC midnight.
 * The frontend only wants "2026-01-31", so convert them. A DATETIME2 (has a time part)
 * is returned as a full ISO string instead.
 */
function fixDates(rows) {
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      const v = row[key];
      if (v instanceof Date) {
        const iso = v.toISOString();
        row[key] = iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
      }
    }
  }
  return rows;
}

/** Run a SELECT and return all rows. Pass a transaction as third arg to run inside it. */
export async function query(text, params = {}, trx = null) {
  const run = async () => {
    const req = trx ? trx.request() : (await getPool()).request();
    const result = await timed(text, () => bind(req, params).query(text));
    return fixDates(result.recordset || []);
  };
  return trx ? run() : withRetry(run);
}

/** Log any statement slower than SLOW_SQL_MS (default 2000) so a slow page can be traced in the server / Vercel logs. */
const SLOW_MS = Number(process.env.SLOW_SQL_MS || 2000);
async function timed(text, fn) {
  const started = Date.now();
  try { return await fn(); }
  finally {
    const ms = Date.now() - started;
    if (ms >= SLOW_MS) console.warn(`[slow sql] ${ms} ms: ${text.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
  }
}

/**
 * Run several SELECTs in ONE round trip to SQL Server (statements separated by ';').
 * Returns one array of rows per statement, in order. Used by the dashboard: 8 small queries
 * as one batch instead of 8 connections/round trips, which matters a lot over the internet.
 */
export async function queryMany(text, params = {}) {
  return withRetry(async () => {
    const req = (await getPool()).request();
    const result = await timed(text, () => bind(req, params).query(text));
    return result.recordsets.map((rs) => fixDates(rs));
  });
}

/** Like query() but returns just the first row (or null). */
export async function one(text, params = {}, trx = null) {
  const rows = await query(text, params, trx);
  return rows[0] || null;
}

/** Run an INSERT / UPDATE / DELETE. Returns how many rows were affected. */
export async function exec(text, params = {}, trx = null) {
  const req = trx ? trx.request() : (await getPool()).request();
  const result = await bind(req, params).query(text);
  return result.rowsAffected[0] || 0;
}

/** Start a transaction. Caller must commit() or rollback(). */
export async function begin() {
  const trx = new sql.Transaction(await getPool());
  await trx.begin();
  return trx;
}

/** Health check used by /api/health and on start-up. */
export async function dbStatus() {
  try {
    const row = await one('SELECT DB_NAME() AS db, @@SERVERNAME AS server');
    return { ok: true, ...row };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export { sql };
