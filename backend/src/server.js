// Entry point: `npm run dev` (auto-restarts on file change) or `npm start`.
import { env, assertEnv } from './config/env.js';
import { createApp } from './app.js';
import { dbStatus } from './config/db.js';

assertEnv();
const app = createApp();
app.listen(env.port, async () => {
  console.log(`DcAMC API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  const db = await dbStatus();
  console.log(db.ok ? `SQL Server connected: ${db.server}/${db.db}` : `SQL Server NOT reachable: ${db.error}`);
});
process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
