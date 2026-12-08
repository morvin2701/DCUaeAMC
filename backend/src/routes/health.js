import { Router } from 'express';
import { dbStatus } from '../config/db.js';
import { wrap } from '../utils/httpError.js';

// GET /api/health — is the API up and can it reach SQL Server? (no login needed)
const r = Router();
r.get('/health', wrap(async (_req, res) => {
  const db = await dbStatus();
  res.status(db.ok ? 200 : 503).json({ success: db.ok, app: 'DcAMC API', db, time: new Date().toISOString() });
}));
export default r;
