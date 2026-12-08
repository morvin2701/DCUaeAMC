// Login and users of the software.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, one, exec } from '../config/db.js';
import { requireAuth, requireAdmin, signToken } from '../middleware/auth.js';
import { wrap, badRequest, unauthorized, notFound } from '../utils/httpError.js';
import { text, idParam } from '../utils/validate.js';

const r = Router();
const publicUser = (u) => ({ id: u.ID, username: u.USERNAME, name: u.FULL_NAME, role: u.ROLE || 'USER', active: !!u.ACTIVE, createdAt: u.CREATED_AT });

// POST /api/auth/login { username, password } → { token, user }
r.post('/auth/login', wrap(async (req, res) => {
  // Username is not case sensitive: "VK", "vk" and "Vk" are the same login.
  const username = text(req.body, 'username', { required: true, label: 'Username' }).toLowerCase();
  const password = text(req.body, 'password', { required: true, label: 'Password' });
  const user = await one('SELECT * FROM APP_USER WHERE LOWER(USERNAME) = @u AND ACTIVE = 1', { u: username });
  if (!user || !bcrypt.compareSync(password, user.PASSWORD_HASH)) throw unauthorized('Invalid username or password', 'BAD_LOGIN');
  res.json({ success: true, token: signToken(user), user: publicUser(user) });
}));

// GET /api/auth/me → the signed-in user (also used by the frontend to check the token still works)
r.get('/auth/me', requireAuth, wrap(async (req, res) => {
  const user = await one('SELECT * FROM APP_USER WHERE ID = @id', { id: req.user.id });
  if (!user) throw unauthorized();
  res.json({ success: true, user: publicUser(user) });
}));

// PUT /api/auth/password { currentPassword, newPassword }
r.put('/auth/password', requireAuth, wrap(async (req, res) => {
  const current = text(req.body, 'currentPassword', { required: true, label: 'Current password' });
  const next = text(req.body, 'newPassword', { required: true, label: 'New password' });
  if (next.length < 6) throw badRequest('New password must be at least 6 characters.');
  const user = await one('SELECT * FROM APP_USER WHERE ID = @id', { id: req.user.id });
  if (!bcrypt.compareSync(current, user.PASSWORD_HASH)) throw badRequest('Current password is wrong.');
  await exec('UPDATE APP_USER SET PASSWORD_HASH = @h WHERE ID = @id', { h: bcrypt.hashSync(next, 10), id: user.ID });
  res.json({ success: true, message: 'Password changed.' });
}));

// ---- user management (so each partner can have a login); ADMIN only ----
r.get('/users', requireAuth, requireAdmin, wrap(async (_req, res) => {
  const rows = await query('SELECT * FROM APP_USER ORDER BY USERNAME');
  res.json({ success: true, rows: rows.map(publicUser) });
}));

r.post('/users', requireAuth, requireAdmin, wrap(async (req, res) => {
  const username = text(req.body, 'username', { required: true, max: 50, label: 'Username' }).toLowerCase();
  const name = text(req.body, 'name', { required: true, max: 100, label: 'Full name' });
  const password = text(req.body, 'password', { required: true, label: 'Password' });
  if (password.length < 6) throw badRequest('Password must be at least 6 characters.');
  await exec('INSERT INTO APP_USER (USERNAME, PASSWORD_HASH, FULL_NAME) VALUES (@u, @h, @n)', { u: username, h: bcrypt.hashSync(password, 10), n: name });
  res.status(201).json({ success: true, message: `User ${username} created.` });
}));

// PUT /api/users/:id { name, active, password? } — reset a password or disable a login
r.put('/users/:id', requireAuth, requireAdmin, wrap(async (req, res) => {
  const id = idParam(req.params.id);
  const user = await one('SELECT * FROM APP_USER WHERE ID = @id', { id });
  if (!user) throw notFound('User not found');
  const name = text(req.body, 'name', { max: 100 }) || user.FULL_NAME;
  const active = req.body.active == null ? user.ACTIVE : (req.body.active ? 1 : 0);
  if (!active && id === req.user.id) throw badRequest('You cannot disable your own login.');
  const password = text(req.body, 'password');
  if (password && password.length < 6) throw badRequest('Password must be at least 6 characters.');
  await exec('UPDATE APP_USER SET FULL_NAME = @n, ACTIVE = @a, PASSWORD_HASH = COALESCE(@h, PASSWORD_HASH) WHERE ID = @id',
    { n: name, a: active, h: password ? bcrypt.hashSync(password, 10) : null, id });
  res.json({ success: true, message: 'User updated.' });
}));

export default r;
