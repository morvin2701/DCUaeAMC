// Shared money calculations used by several routes. Keeping them here means a customer's
// outstanding or an account's balance is computed the same way everywhere.
import { one, exec, query, money } from '../config/db.js';

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Columns to add to any "SELECT … FROM CUSTOMER c":
 *   TOTAL_BILLED   = all invoices of the customer (software price + AMC renewals + other)
 *   TOTAL_RECEIVED = all RECEIPT vouchers of the customer
 *   ADVANCE        = receipts marked as advance (category 'Advance')
 */
export const CUSTOMER_TOTALS_SQL = `
  COALESCE((SELECT SUM(i.AMOUNT) FROM INVOICE i WHERE i.CUSTOMER_ID = c.ID), 0) AS TOTAL_BILLED,
  COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.CUSTOMER_ID = c.ID AND v.VCH_TYPE = 'RECEIPT'), 0) AS TOTAL_RECEIVED,
  COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.CUSTOMER_ID = c.ID AND v.VCH_TYPE = 'RECEIPT' AND v.CATEGORY = 'Advance'), 0) AS ADVANCE,
  (SELECT MAX(v.VCH_DATE) FROM VOUCHER v WHERE v.CUSTOMER_ID = c.ID AND v.VCH_TYPE = 'RECEIPT') AS LAST_RECEIPT_DATE`;

/** OUTSTANDING = billed − received, added to a customer row. */
export function withOutstanding(row) {
  if (row) row.OUTSTANDING = round2(row.TOTAL_BILLED - row.TOTAL_RECEIVED);
  return row;
}

/**
 * Balance of an account "a" (cash in hand):
 *   opening + receipts collected + capital put in + transfers received
 *           − payments made − drawings taken − transfers given
 */
export const ACCOUNT_BALANCE_SQL = `
  a.OPENING_BAL
  + COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE IN ('RECEIPT','CAPITAL')), 0)
  + COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.TO_ACCOUNT_ID = a.ID AND v.VCH_TYPE = 'TRANSFER'), 0)
  - COALESCE((SELECT SUM(v.AMOUNT) FROM VOUCHER v WHERE v.ACCOUNT_ID = a.ID AND v.VCH_TYPE IN ('PAYMENT','DRAWING','TRANSFER')), 0) AS BALANCE`;

/** Next voucher number: one running series for every voucher type. Locks the table inside the transaction. */
export async function nextVoucherNo(trx) {
  const row = await one('SELECT ISNULL(MAX(VCH_NO), 0) + 1 AS N FROM VOUCHER WITH (UPDLOCK, HOLDLOCK)', {}, trx);
  return row.N;
}

/**
 * Re-read every receipt linked to an EMI instalment and store the total + status on it.
 * Called after a receipt is added, changed or deleted so the instalment never goes out of sync.
 */
export async function recalcInstallment(installmentId, trx) {
  if (!installmentId) return;
  const inst = await one('SELECT ID, AMOUNT FROM EMI_INSTALLMENT WHERE ID = @id', { id: installmentId }, trx);
  if (!inst) return;
  const paid = (await one("SELECT COALESCE(SUM(AMOUNT), 0) AS S FROM VOUCHER WHERE INSTALLMENT_ID = @id AND VCH_TYPE = 'RECEIPT'", { id: installmentId }, trx)).S;
  const status = paid >= inst.AMOUNT - 0.005 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
  await exec('UPDATE EMI_INSTALLMENT SET PAID_AMOUNT = @p, STATUS = @s WHERE ID = @id', { p: money(paid), s: status, id: installmentId }, trx);
}

/** Income / expense / profit between two dates (inclusive); dates may be null for "all time". */
export async function profitSummary(from, to) {
  const where = ['1 = 1'];
  const params = {};
  if (from) { where.push('VCH_DATE >= @from'); params.from = from; }
  if (to) { where.push('VCH_DATE <= @to'); params.to = to; }
  const rows = await query(`SELECT VCH_TYPE, COALESCE(SUM(AMOUNT), 0) AS TOTAL FROM VOUCHER WHERE ${where.join(' AND ')} GROUP BY VCH_TYPE`, params);
  const byType = Object.fromEntries(rows.map((r) => [r.VCH_TYPE, Number(r.TOTAL)]));
  const income = byType.RECEIPT || 0;
  const expenses = byType.PAYMENT || 0;
  return { income, expenses, profit: round2(income - expenses), capital: byType.CAPITAL || 0, drawings: byType.DRAWING || 0 };
}
