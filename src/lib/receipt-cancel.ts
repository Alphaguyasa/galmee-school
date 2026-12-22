/** Cancelling a fee payment recorded by mistake: the receipt stays, a cancellation is counted on its own day. */

/** Ready reasons; "other" is typed. The words are stored as chosen, in the language of the screen. */
export const CANCEL_REASONS = ["wrongStudent", "wrongAmount", "twice", "other"] as const;

/** The data API's "no such table", "no such function" and "no such column": the database part is not there yet. */
const MISSING = new Set(["PGRST205", "PGRST202", "PGRST200", "42P01", "42883"]);
export const isMissing = (error: { code?: string | null } | null | undefined): boolean => MISSING.has(error?.code ?? "");

export const CANCELLATION_COLUMNS = "receipt_id, receipt_no, amount, method, reason, created_at, received_at, invoice_id, full_name, grade, section, description, cancelled_by";
export type CancellationRow = {
  receipt_id: string; receipt_no: number; amount: number | string; method: string; reason: string; created_at: string; received_at: string;
  invoice_id: string; full_name: string; grade: string; section: string; description: string; cancelled_by: string;
};

export type CancelErrorKey = "cancelErrorRole" | "cancelErrorReason" | "errorLocked" | "errorSave";
export function cancelErrorKey(message: string | null | undefined): CancelErrorKey {
  const m = message?.trim() ?? "";
  if (m === "forbidden") return "cancelErrorRole";
  if (m === "reason_required") return "cancelErrorReason";
  return /^(locked|paused)$/.test(m) ? "errorLocked" : "errorSave";
}

/** What was paid on a bill right after this receipt: earlier receipts, without those cancelled before it was given. */
export function paidUpTo(
  receipts: readonly { receiptId: string; receiptNo: number; amount: number; createdAt: string }[],
  cancelledAt: ReadonlyMap<string, string>,
  receipt: { receiptNo: number; createdAt: string },
): number {
  const at = Date.parse(receipt.createdAt);
  const cents = receipts
    .filter((r) => r.receiptNo <= receipt.receiptNo)
    .filter((r) => {
      const gone = cancelledAt.get(r.receiptId);
      return gone === undefined || Date.parse(gone) > at;
    })
    .reduce((s, r) => s + Math.round(r.amount * 100), 0);
  return cents / 100;
}
