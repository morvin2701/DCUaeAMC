/* =====================================================================================
   DcAMC database — one script per table group. Applied by `npm run db:apply`
   (scripts/applySchema.js), which records each file in SCHEMA_VER so it runs only once.

   Money is DECIMAL(18,2) in AED. Dates are DATE (no time). Timestamps are UTC.
   ===================================================================================== */

/* ---------- Login users of this software (DataCare staff / partners) ---------- */
CREATE TABLE APP_USER (
  ID            INT IDENTITY(1,1) PRIMARY KEY,
  USERNAME      NVARCHAR(50)  NOT NULL UNIQUE,
  PASSWORD_HASH NVARCHAR(200) NOT NULL,        -- bcrypt hash, never the plain password
  FULL_NAME     NVARCHAR(100) NOT NULL,
  ACTIVE        BIT           NOT NULL DEFAULT 1,
  CREATED_AT    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

/* ---------- Accounts = "who holds the money" ----------
   KIND = COMPANY  : the firm's own cash / bank (one row, opening balance 10000)
   KIND = PARTNER  : one row per partner. SHARE_PCT is the partner's profit share.
   Every voucher moves money into or out of exactly one account (or between two
   accounts for a transfer), so an account's balance is always:
     OPENING_BAL + money in − money out.                                          */
CREATE TABLE ACCOUNT (
  ID           INT IDENTITY(1,1) PRIMARY KEY,
  NAME         NVARCHAR(100) NOT NULL,
  KIND         VARCHAR(10)   NOT NULL CHECK (KIND IN ('COMPANY','PARTNER')),
  SHARE_PCT    DECIMAL(5,2)  NOT NULL DEFAULT 0,  -- profit share %, partners only
  OPENING_BAL  DECIMAL(18,2) NOT NULL DEFAULT 0,  -- cash this account held before the software started
  OPENING_DATE DATE          NULL,
  MOBILE       NVARCHAR(20)  NULL,
  EMAIL        NVARCHAR(100) NULL,
  ACTIVE       BIT           NOT NULL DEFAULT 1,
  CREATED_AT   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

/* ---------- Party master: every customer (jeweller) we installed software for ---------- */
CREATE TABLE CUSTOMER (
  ID               INT IDENTITY(1,1) PRIMARY KEY,
  NAME             NVARCHAR(150) NOT NULL,        -- jeweller / shop name
  CONTACT_PERSON   NVARCHAR(100) NULL,            -- party name (owner / contact)
  MOBILE           NVARCHAR(20)  NULL,
  EMAIL            NVARCHAR(100) NULL,
  ADDRESS          NVARCHAR(300) NULL,
  CITY             NVARCHAR(60)  NULL,
  COUNTRY          NVARCHAR(60)  NULL DEFAULT 'UAE',
  SOFTWARE_NAME    NVARCHAR(100) NULL,            -- e.g. DataCare Jewellery ERP
  SOFTWARE_VERSION NVARCHAR(50)  NULL,            -- BASIC / PRO / ADVANCE / ENTERPRISE …
  SERVER_DETAILS   NVARCHAR(500) NULL,            -- where it runs: IP, login notes, hosting
  SOFTWARE_AMOUNT  DECIMAL(18,2) NOT NULL DEFAULT 0, -- price of the software (one-time)
  AMC_AMOUNT       DECIMAL(18,2) NOT NULL DEFAULT 0, -- yearly AMC charge
  START_DATE       DATE          NULL,            -- current contract period start
  END_DATE         DATE          NULL,            -- always START_DATE + 1 year − 1 day (1 Jan → 31 Dec)
  STATUS           VARCHAR(10)   NOT NULL DEFAULT 'ACTIVE' CHECK (STATUS IN ('ACTIVE','INACTIVE')),
  NOTES            NVARCHAR(1000) NULL,
  CREATED_AT       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
  UPDATED_AT       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

/* ---------- Invoices = what a customer owes us ----------
   One SOFTWARE row is created automatically with the customer (its price).
   Every AMC renewal adds an AMC row. Extra work can be added as OTHER.
   Customer outstanding = SUM(INVOICE.AMOUNT) − SUM(RECEIPT vouchers of that customer). */
CREATE TABLE INVOICE (
  ID          INT IDENTITY(1,1) PRIMARY KEY,
  CUSTOMER_ID INT           NOT NULL REFERENCES CUSTOMER(ID) ON DELETE CASCADE,
  INV_DATE    DATE          NOT NULL,
  INV_TYPE    VARCHAR(10)   NOT NULL CHECK (INV_TYPE IN ('SOFTWARE','AMC','OTHER')),
  DESCRIPTION NVARCHAR(300) NULL,
  AMOUNT      DECIMAL(18,2) NOT NULL,
  CREATED_AT  DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

/* ---------- EMI: a customer pays the software price in monthly instalments ---------- */
CREATE TABLE EMI_PLAN (
  ID           INT IDENTITY(1,1) PRIMARY KEY,
  CUSTOMER_ID  INT           NOT NULL REFERENCES CUSTOMER(ID) ON DELETE CASCADE,
  TOTAL_AMOUNT DECIMAL(18,2) NOT NULL,
  INSTALLMENTS INT           NOT NULL,              -- how many monthly payments
  START_DATE   DATE          NOT NULL,              -- first due date
  NOTES        NVARCHAR(300) NULL,
  CREATED_AT   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE EMI_INSTALLMENT (
  ID          INT IDENTITY(1,1) PRIMARY KEY,
  PLAN_ID     INT           NOT NULL REFERENCES EMI_PLAN(ID) ON DELETE CASCADE,
  CUSTOMER_ID INT           NOT NULL,                -- copied from the plan for easy reminder queries
  SEQ_NO      INT           NOT NULL,                -- 1, 2, 3 …
  DUE_DATE    DATE          NOT NULL,
  AMOUNT      DECIMAL(18,2) NOT NULL,
  PAID_AMOUNT DECIMAL(18,2) NOT NULL DEFAULT 0,      -- kept in sync from the receipt vouchers linked to it
  STATUS      VARCHAR(10)   NOT NULL DEFAULT 'PENDING' CHECK (STATUS IN ('PENDING','PARTIAL','PAID'))
);

/* ---------- Voucher: the ONE entry screen for all money movement ----------
   VCH_TYPE  RECEIPT  money comes IN to ACCOUNT_ID (received by), usually from CUSTOMER_ID  → income
             PAYMENT  money goes OUT of ACCOUNT_ID (paid by) for an expense CATEGORY       → expense
             TRANSFER money moves from ACCOUNT_ID to TO_ACCOUNT_ID (partner hands cash to the company …)
             CAPITAL  a partner puts personal money IN to ACCOUNT_ID (their own account)
             DRAWING  a partner takes money OUT of ACCOUNT_ID for personal use (profit withdrawal)
   This mirrors the "incomes and expenses" sheet: date, credit/debit, amount, details.      */
CREATE TABLE VOUCHER (
  ID             INT IDENTITY(1,1) PRIMARY KEY,
  VCH_NO         INT           NOT NULL UNIQUE,       -- one running number for every voucher
  VCH_DATE       DATE          NOT NULL,
  VCH_TYPE       VARCHAR(10)   NOT NULL CHECK (VCH_TYPE IN ('RECEIPT','PAYMENT','TRANSFER','CAPITAL','DRAWING')),
  AMOUNT         DECIMAL(18,2) NOT NULL CHECK (AMOUNT > 0),
  ACCOUNT_ID     INT           NOT NULL REFERENCES ACCOUNT(ID),   -- the account money goes in to / out of
  TO_ACCOUNT_ID  INT           NULL     REFERENCES ACCOUNT(ID),   -- TRANSFER only: receiving account
  CUSTOMER_ID    INT           NULL     REFERENCES CUSTOMER(ID) ON DELETE SET NULL, -- RECEIPT: which customer paid
  INSTALLMENT_ID INT           NULL     REFERENCES EMI_INSTALLMENT(ID), -- RECEIPT: EMI it clears (unlinked in code before an EMI plan is deleted)
  CATEGORY       NVARCHAR(60)  NULL,    -- PAYMENT: Salary, Rent, Hosting, Travel … ; RECEIPT: Software / AMC / Other
  PAY_MODE       VARCHAR(10)   NOT NULL DEFAULT 'CASH' CHECK (PAY_MODE IN ('CASH','BANK','CHEQUE','ONLINE','OTHER')),
  REFERENCE      NVARCHAR(100) NULL,    -- cheque no, transfer reference
  NARRATION      NVARCHAR(500) NULL,    -- details of the entry
  CREATED_AT     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
  UPDATED_AT     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_VOUCHER_DATE ON VOUCHER (VCH_DATE);
CREATE INDEX IX_VOUCHER_CUSTOMER ON VOUCHER (CUSTOMER_ID);
CREATE INDEX IX_VOUCHER_ACCOUNT ON VOUCHER (ACCOUNT_ID);

/* ---------- Leads: prospects we follow up until they buy (WON) or drop (LOST) ---------- */
CREATE TABLE LEAD (
  ID             INT IDENTITY(1,1) PRIMARY KEY,
  COMPANY_NAME   NVARCHAR(150) NOT NULL,
  CONTACT_PERSON NVARCHAR(100) NULL,
  MOBILE         NVARCHAR(20)  NULL,
  EMAIL          NVARCHAR(100) NULL,
  CITY           NVARCHAR(60)  NULL,
  SOURCE         NVARCHAR(60)  NULL,     -- Reference, Walk-in, Instagram, Exhibition …
  REQUIREMENT    NVARCHAR(500) NULL,     -- what they want
  EXPECTED_VALUE DECIMAL(18,2) NULL,     -- rough deal size
  STATUS         VARCHAR(12)   NOT NULL DEFAULT 'NEW'
                 CHECK (STATUS IN ('NEW','CONTACTED','FOLLOW_UP','DEMO','QUOTATION','WON','LOST')),
  NEXT_FOLLOW_UP DATE          NULL,     -- when we must call next
  NOTES          NVARCHAR(1000) NULL,
  CREATED_AT     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
  UPDATED_AT     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

/* Every call / visit made for a lead */
CREATE TABLE LEAD_FOLLOWUP (
  ID             INT IDENTITY(1,1) PRIMARY KEY,
  LEAD_ID        INT           NOT NULL REFERENCES LEAD(ID) ON DELETE CASCADE,
  FU_DATE        DATE          NOT NULL,
  NOTES          NVARCHAR(1000) NOT NULL,
  OUTCOME        NVARCHAR(60)  NULL,     -- Interested, Call back, Not reachable …
  NEXT_FOLLOW_UP DATE          NULL,
  CREATED_AT     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

/* ---------- Which schema files have been applied ---------- */
CREATE TABLE SCHEMA_VER (
  SCRIPT_NAME NVARCHAR(200) PRIMARY KEY,
  APPLIED_AT  DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
