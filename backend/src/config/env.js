// Reads every setting from backend/.env (loaded by dotenv) and gives it a safe default.
// All other files import `env` from here instead of touching process.env directly,
// so there is one place to see what the server can be configured with.
import 'dotenv/config';

const num = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 4100),

  // Frontend origins allowed by CORS in production (comma separated)
  corsOrigins: (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // SQL Server connection
  db: {
    server: process.env.DB_SERVER || '127.0.0.1',
    port: num(process.env.DB_PORT, 1433),
    database: process.env.DB_NAME || 'DcAmc',
    user: process.env.DB_USER || 'sa',
    password: process.env.DB_PASSWORD || '',
    auth: (process.env.DB_AUTH || 'sql').toLowerCase(), // sql | ntlm
    domain: process.env.DB_DOMAIN || '',
  },

  jwtSecret: process.env.JWT_SECRET || '',

  // First admin created by db:apply
  admin: {
    user: process.env.ADMIN_USER || 'admin',
    password: process.env.ADMIN_PASSWORD || 'admin123',
  },
};

/** Called once on start: complain about missing secrets, refuse to start in production. */
export function assertEnv() {
  const problems = [];
  if (!env.jwtSecret || env.jwtSecret === 'change_me') problems.push('JWT_SECRET is not set');
  if (!env.db.password || env.db.password === 'change_me') problems.push('DB_PASSWORD is not set');
  if (env.isProd && env.corsOrigins.length === 0) problems.push('CORS_ORIGIN must list the frontend URL in production');
  if (problems.length) {
    const msg = `[env] ${problems.join('; ')}`;
    if (env.isProd) throw new Error(msg);
    console.warn(`${msg} — using development defaults`);
    if (!env.jwtSecret || env.jwtSecret === 'change_me') env.jwtSecret = 'dev-only-jwt-secret';
  }
}
