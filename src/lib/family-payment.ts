/**
 * One sum from a parent for several fee bills (more than one child, or several months). The money is laid on the bills
 * in order, oldest first, and every bill gets its own payment and receipt number, so the books stay as they are.
 */
export type OpenBill = { invoiceId: string; studentId: string; fullName: string; classLabel: string; description: string; periodKey: string; dueDate: string | null; remaining: number };

const cents = (n: number) => Math.round(n * 100);

/** The oldest bill first; a bill without a pay-by day after those of the same period. */
export function inPayOrder(bills: readonly OpenBill[]): OpenBill[] {
  return [...bills].sort(
    (a, b) =>
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.periodKey.localeCompare(b.periodKey) || a.fullName.localeCompare(b.fullName) || a.invoiceId.localeCompare(b.invoiceId),
  );
}

export type Share = { invoiceId: string; amount: number };

/** What each bill gets of `amount`, in the given order. `left` is money above everything that is owed: it cannot be taken. */
export function layOut(amount: number, bills: readonly { invoiceId: string; remaining: number }[]): { shares: Share[]; left: number } {
  let rest = cents(amount);
  const shares: Share[] = [];
  for (const b of bills) {
    const take = Math.min(rest, cents(b.remaining));
    if (take <= 0) continue;
    shares.push({ invoiceId: b.invoiceId, amount: take / 100 });
    rest -= take;
  }
  return { shares, left: Math.max(0, rest) / 100 };
}

export const owedInAll = (bills: readonly { remaining: number }[]) => bills.reduce((s, b) => s + cents(b.remaining), 0) / 100;

/** The typed amount in birr, or null when it is not a sum above zero with at most two decimals. */
export function readAmount(text: string): number | null {
  const clean = text.trim().replace(/,/g, "");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return n > 0 ? n : null;
}

/** More bills than one family has in a year; the combined receipt reads no more either. */
export const MAX_FAMILY_RECEIPTS = 60;

/** The receipt ids in the address of a combined receipt: valid ones only, each once. */
export function receiptIds(param: string | string[] | undefined): string[] {
  if (typeof param !== "string") return [];
  const ids = param.split(",").filter((id) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id));
  return [...new Set(ids)].slice(0, MAX_FAMILY_RECEIPTS);
}
