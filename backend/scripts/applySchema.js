// Creates the tables: runs every database/*.sql file (in name order) that is not yet
// recorded in SCHEMA_VER, then seeds the first admin user, the company account and the
// three partners if those tables are empty.
//   cd backend && npm run db:apply
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { getPool, query, exec, one, money } from '../src/config/db.js';

const here = dirname(fileURLToPath(import.meta.url));
const sqlDir = join(here, '..', 'database');

async function applied() {
  try { return new Set((await query('SELECT SCRIPT_NAME FROM SCHEMA_VER')).map((r) => r.SCRIPT_NAME)); }
  catch { return new Set(); } // SCHEMA_VER does not exist yet on a brand-new database
}

async function applyScripts() {
  const done = await applied();
  const files = readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
  const pool = await getPool();
  for (const f of files) {
    if (done.has(f)) { console.log(`skip   ${f}`); continue; }
    const text = readFileSync(join(sqlDir, f), 'utf8');
    // .batch() allows several statements in one go (CREATE TABLE …; CREATE INDEX …).
    // A line with only "GO" splits the file into separate batches (needed when a later
    // statement uses a column the earlier statement just added).
    for (const part of text.split(/^\s*GO\s*$/im)) if (part.trim()) await pool.request().batch(part);
    await exec('INSERT INTO SCHEMA_VER (SCRIPT_NAME) VALUES (@f)', { f });
    console.log(`apply  ${f}`);
  }
}

async function seed() {
  // First login
  if (!(await one('SELECT TOP 1 ID FROM APP_USER'))) {
    const hash = bcrypt.hashSync(env.admin.password, 10);
    await exec("INSERT INTO APP_USER (USERNAME, PASSWORD_HASH, FULL_NAME, ROLE) VALUES (@u, @h, @n, 'ADMIN')", { u: String(env.admin.user).toLowerCase(), h: hash, n: 'Administrator' });
    console.log(`seed   admin user "${env.admin.user}"`);
  }
  // Company account + the three partners (edit names / shares / opening balances in the Partners page)
  if (!(await one('SELECT TOP 1 ID FROM ACCOUNT'))) {
    const rows = [
      ['DataCare (Company)', 'COMPANY', 0, 10000],
      ['Morvin Vekariya', 'PARTNER', 33.34, 0],
      ['Vikas Barvadiya', 'PARTNER', 33.33, 0],
      ['Shreyash Thumar', 'PARTNER', 33.33, 0],
    ];
    for (const [name, kind, share, opening] of rows) {
      await exec('INSERT INTO ACCOUNT (NAME, KIND, SHARE_PCT, OPENING_BAL, OPENING_DATE) VALUES (@n, @k, @s, @o, CAST(GETDATE() AS DATE))',
        { n: name, k: kind, s: money(share), o: money(opening) });
    }
    console.log('seed   company account + 3 partners');
  }
}

try {
  console.log(`Applying schema to ${env.db.server}/${env.db.database} …`);
  await applyScripts();
  await seed();
  console.log('Done.');
  process.exit(0);
} catch (e) {
  console.error('Schema apply failed:', e.message);
  process.exit(1);
}
