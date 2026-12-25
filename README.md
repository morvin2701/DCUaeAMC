# DcAMC — DataCare AMC Manager

Software for DataCare's own business: the customers we installed software for, their AMC
contracts and renewals, every rupee/dirham in and out (vouchers), EMI collections with
reminders, leads and follow-ups, graph reports, and the partners' hisab.

| Part      | Stack                                   | Runs at                 |
|-----------|-----------------------------------------|-------------------------|
| backend/  | Node.js 20+, Express, SQL Server (mssql) | http://localhost:4100   |
| frontend/ | React 18 (Vite), plain CSS, Recharts     | http://localhost:5173   |

The database is `DcAmc` on the DataCare SQL Server. The backend is completely independent
of the DXB ERP project — nothing is shared or linked.

## Run it locally

```bash
# 1. backend
cd backend
cp .env.example .env        # fill in DB_PASSWORD and JWT_SECRET (already done on Morvin's Mac)
npm install
npm run db:apply            # creates the tables + admin user + company account + 3 partners (safe to re-run)
npm run dev                 # API on :4100, restarts on file change

# 2. frontend (second terminal)
cd frontend
npm install
npm run dev                 # UI on :5173, /api is proxied to :4100
```

First login: **admin / admin123** — change it in Settings, then add a login for each partner.

## How the money model works (read this once)

* **Customer** — party master. `SOFTWARE_AMOUNT` is the one-time price, `AMC_AMOUNT` the yearly
  charge. `END_DATE` is never typed: it is always `START_DATE + 1 year − 1 day`
  (1 Jan 2026 → 31 Dec 2026). *Renew AMC* adds an AMC invoice and moves the period forward.
* **Invoice** — what a customer owes: a SOFTWARE row is created with the customer, each renewal adds
  an AMC row, extra work is OTHER. `Outstanding = Σ invoices − Σ receipts` of that customer.
* **Voucher** — the ONE screen for all money movement (like the "incomes and expenses" sheet):
  * `RECEIPT`  money in → income. Linked to a customer and optionally to an EMI instalment.
  * `PAYMENT`  money out → expense, with a category (Salary, Rent, Hosting …).
  * `TRANSFER` between two accounts (e.g. a partner hands collected cash to the company).
  * `CAPITAL`  a partner puts personal money in. `DRAWING` a partner takes money out.
* **Account** — who holds the money: one COMPANY account (opening 10,000) + one per PARTNER with a
  profit-share %. `Balance = opening + money in − money out`. The *Partners & Hisab* page shows for
  each partner: cash held, profit share (`net profit × share%`), and `settle = held − (share + capital − drawings)`.
* **EMI plan** — splits an amount into monthly instalments; unpaid ones appear in *Reminders*.
  Recording a receipt against an instalment marks it PARTIAL / PAID automatically.

## Folder map

```
backend/
  database/001_schema.sql      all tables, commented
  scripts/applySchema.js       runs the .sql files once, seeds admin + accounts
  src/config/env.js            reads .env            src/config/db.js   SQL Server pool + query helpers
  src/middleware/auth.js       JWT login check       src/middleware/errorHandler.js  errors → JSON
  src/services/ledger.js       shared balance maths (outstanding, account balance, EMI recalc)
  src/routes/*.js              one file per screen: auth, customers, invoices, emi, vouchers, accounts, leads, reports
frontend/src/
  api/                         axios client + every endpoint in index.js
  components/ui/index.jsx      Button, Card, DataTable, Modal, Field, Badge, StatCard …
  components/VoucherForm.jsx   the voucher entry form (used from 5 places)
  components/CustomerForm.jsx  add/edit customer
  components/layout/           sidebar + topbar shell (responsive)
  pages/                       one file per screen
  styles/                      variables.css (design tokens) → base → layout → components
```

## API (all under `/api`, JSON, `Authorization: Bearer <token>` except login/health)

`POST auth/login` · `GET customers` · `GET/PUT/DELETE customers/:id` · `POST customers/:id/renew` ·
`POST invoices` · `GET/POST emi/plans` · `GET reminders?days=` · `GET/POST vouchers` · `PUT/DELETE vouchers/:id` ·
`GET accounts` · `GET accounts/:id/statement` · `GET hisab?from&to` · `GET/POST leads` · `POST leads/:id/followups` ·
`GET reports/monthly?year` · `GET reports/categories?year` · `GET reports/outstanding` · `GET dashboard`

## Deploy (how it is live today)

Both the React frontend **and** the Node API run on one Vercel project, `dcuaeamc`
(https://dcuaeamc.vercel.app). Only the SQL Server database stays on the DataCare Windows server.

* **GitHub → Vercel**: the repo `morvin2701/DCUaeAMC` is connected to the Vercel project.
  Every `git push origin main` builds and goes live in about 1 minute. Nothing else to do.
* **How one project serves both**: `vercel.json` at the root says build = `npm run build`
  (installs + builds `frontend/`), output = `frontend/dist`. Requests to `/api/*` are rewritten to
  `api/index.js`, a serverless function that exports the Express app from `backend/src/app.js`;
  every other path falls back to `index.html` (React router). Region `bom1` (Mumbai), near the DB.
* **Environment variables** (Vercel → Project → Settings → Environment Variables):
  `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_AUTH`, `JWT_SECRET`,
  `CORS_ORIGIN=https://dcuaeamc.vercel.app`, `VITE_API_URL=/api`.
* **Database changes**: new `backend/database/NNN_*.sql` files are applied from a laptop with
  `cd backend && npm run db:apply` (uses `backend/.env`); Vercel never runs migrations.
* **Vercel only deploys commits whose author e-mail belongs to the Vercel account**
  (vekariyamorvin@gmail.com). The repo's local git config already sets that.
* Logs / past deploys: `vercel ls dcuaeamc` or the Vercel dashboard.
