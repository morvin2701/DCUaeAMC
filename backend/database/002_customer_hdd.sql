/* Customer HDD code — the unique code of each customer's installation, e.g. DC0001WBST.
   Typed by the user when adding the customer. Unique across customers (NULL allowed for old rows). */
ALTER TABLE CUSTOMER ADD HDD NVARCHAR(20) NULL;
GO
CREATE UNIQUE INDEX UX_CUSTOMER_HDD ON CUSTOMER (HDD) WHERE HDD IS NOT NULL;
