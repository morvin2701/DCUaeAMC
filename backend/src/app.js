// Builds the Express app: JSON parsing, CORS, the routes, and the error handler.
import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customers.js';
import invoiceRoutes from './routes/invoices.js';
import emiRoutes from './routes/emi.js';
import voucherRoutes from './routes/vouchers.js';
import accountRoutes from './routes/accounts.js';
import leadRoutes from './routes/leads.js';
import reportRoutes from './routes/reports.js';

// localhost and LAN addresses are always allowed while developing
const PRIVATE_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;
const isPrivateOrigin = (origin) => { try { return PRIVATE_HOST.test(new URL(origin).hostname); } catch { return false; } };

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);                       // same-origin / curl
      if (env.corsOrigins.includes(origin)) return cb(null, true);
      if (!env.isProd && isPrivateOrigin(origin)) return cb(null, true);
      cb(null, false);
    },
  }));

  // Open routes
  app.use('/api', healthRoutes);
  app.use('/api', authRoutes);     // /auth/login is open; /auth/me, /users check the token themselves
  // Everything below needs a valid login token
  app.use('/api', requireAuth, customerRoutes, invoiceRoutes, emiRoutes, voucherRoutes, accountRoutes, leadRoutes, reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
