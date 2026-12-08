// Vercel entry point for the API.
// On Vercel there is no `node src/server.js` — instead every request to /api/* is
// rewritten (see vercel.json) to this serverless function, which hands it to the
// same Express app that runs on the Windows server / your laptop (backend/src/app.js).
// Settings come from the Vercel project's environment variables, not from backend/.env.
import { assertEnv } from '../backend/src/config/env.js';
import { createApp } from '../backend/src/app.js';

assertEnv();
const app = createApp();

export default app;
