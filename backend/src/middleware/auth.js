// Login protection. The frontend sends "Authorization: Bearer <token>" on every call;
// here the token is checked and the user is placed on req.user.
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unauthorized } from '../utils/httpError.js';

export function signToken(user) {
  return jwt.sign({ id: user.ID, username: user.USERNAME, name: user.FULL_NAME }, env.jwtSecret, { expiresIn: '7d' });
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
