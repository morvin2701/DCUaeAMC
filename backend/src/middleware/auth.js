// Login protection. The frontend sends "Authorization: Bearer <token>" on every call;
// here the token is checked and the user is placed on req.user.
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unauthorized, forbidden } from '../utils/httpError.js';
import { one } from '../config/db.js';

export function signToken(user) {
  return jwt.sign({ id: user.ID, username: user.USERNAME, name: user.FULL_NAME, role: user.ROLE }, env.jwtSecret, { expiresIn: '7d' });
}

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(unauthorized());
  try {
    req.user = jwt.verify(token, env.jwtSecret);
    next();
  } catch {
    next(unauthorized('Session expired, please sign in again', 'TOKEN_EXPIRED'));
  }
}

/** Only ADMIN users (Morvin) may manage logins. The role is read fresh from the database, not trusted from the token. */
export async function requireAdmin(req, _res, next) {
  try {
    const row = await one('SELECT ROLE FROM APP_USER WHERE ID = @id AND ACTIVE = 1', { id: req.user.id });
    if (!row || row.ROLE !== 'ADMIN') return next(forbidden('Only the administrator can manage users.'));
    next();
  } catch (e) { next(e); }
}
