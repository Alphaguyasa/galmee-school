/** Correcting fee bills that were already made (sc_change_bills): the right price, one other amount, or cancelled. */
export const BILL_CHANGES = ["price", "amount", "cancel"] as const;
export type BillChange = (typeof BILL_CHANGES)[number];

export const PRICE_REASONS = ["wrongPrice", "agreed", "other"] as const;
export const CANCEL_BILL_REASONS = ["left", "madeByMistake", "agreed", "other"] as const;
export type BillReason = (typeof PRICE_REASONS)[number] | (typeof CANCEL_BILL_REASONS)[number];
export const reasonsFor = (change: BillChange): readonly BillReason[] => (change === "cancel" ? CANCEL_BILL_REASONS : PRICE_REASONS);

/** As many as the database takes at once. */
export const MAX_BILLS = 2000;

export type BillChangeRow = { invoice_id: string; change: string; old_amount: number | string; new_amount: number | string; reason: string; created_by_name: string | null; created_at: string };
export const BILL_CHANGE_COLUMNS = "invoice_id, change, old_amount, new_amount, reason, created_by_name, created_at";

/** The bills whose newest change cancelled them. `rows` in any order. */
export function cancelledBills(rows: readonly Pick<BillChangeRow, "invoice_id" | "change" | "created_at">[]): Set<string> {
  const last = new Map<string, { change: string; at: number }>();
  for (const r of rows) {
    const at = Date.parse(r.created_at);
    const before = last.get(r.invoice_id);
    if (!before || at >= before.at) last.set(r.invoice_id, { change: r.change, at });
  }
  return new Set([...last].flatMap(([id, l]) => (l.change === "cancel" ? [id] : [])));
}

export type BillErrorKey = "billErrorRole" | "billErrorReason" | "billErrorAmount" | "billErrorChoose" | "errorLocked" | "errorSave";
export function billErrorKey(message: string | null | undefined): BillErrorKey {
  switch (message?.trim()) {
    case "forbidden": return "billErrorRole";
    case "reason_required": return "billErrorReason";
    case "bad_amount": return "billErrorAmount";
    case "bad_bills": return "billErrorChoose";
    case "locked": case "paused": return "errorLocked";
    default: return "errorSave";
  }
}

/** Before saving: how many of the chosen bills have already been paid more than the new price before any discount. */
export function paidAbove(bills: readonly { paid: number }[], price: number): number {
  return price > 0 ? bills.filter((b) => b.paid > price).length : 0;
}
