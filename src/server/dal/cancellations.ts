import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cancelErrorKey, CANCELLATION_COLUMNS, isMissing, type CancelErrorKey, type CancellationRow } from "@/lib/receipt-cancel";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

// Not in the generated types until the cancellations table is on the live database.
const untyped = async () => (await createClient()) as unknown as SupabaseClient;

export type CancellationDTO = { receiptId: string; receiptNo: number; amount: number; method: string; reason: string; at: string; fullName: string; classLabel: string; description: string };
const toDTO = (r: CancellationRow): CancellationDTO => ({
  receiptId: r.receipt_id, receiptNo: r.receipt_no, amount: Number(r.amount), method: r.method, reason: r.reason, at: r.created_at,
  fullName: r.full_name, classLabel: `${r.grade} ${r.section}`, description: r.description,
});

type Page = PromiseLike<{ data: unknown[] | null; error: { code: string; message: string } | null }>;
async function read(page: (a: number, b: number) => Page, cap = 5000): Promise<CancellationDTO[]> {
  const { rows } = await readPages<CancellationRow>(async (a, b) => {
    const { data, error } = await page(a, b);
    return isMissing(error) ? { data: [], error: null } : { data: data as CancellationRow[] | null, error };
  }, cap);
  return rows.map(toDTO);
}

/** Cancellations made in [from, to). Empty while the database cannot cancel yet. */
export async function listCancellations(from: string, to: string, cap = 5000): Promise<CancellationDTO[]> {
  const db = await untyped();
  return read((a, b) => db.from("sc_cancellation_details").select(CANCELLATION_COLUMNS).gte("created_at", from).lt("created_at", to).order("created_at").order("receipt_id").range(a, b), cap);
}

/** The cancelled ones among the receipts of these bills. */
export async function listCancelledOfInvoices(invoiceIds: readonly string[]): Promise<Map<string, CancellationDTO>> {
  if (invoiceIds.length === 0) return new Map();
  const db = await untyped();
  const rows = await read((a, b) => db.from("sc_cancellation_details").select(CANCELLATION_COLUMNS).in("invoice_id", invoiceIds).order("receipt_id").range(a, b));
  return new Map(rows.map((r) => [r.receiptId, r]));
}

/** Whether this database can cancel a receipt. */
export async function canCancelReceipts(): Promise<boolean> {
  const { error } = await (await untyped()).from("sc_receipt_cancellations").select("id").limit(1);
  return !error;
}

export async function cancelReceipt(receiptId: string, reason: string): Promise<{ ok: true } | { ok: false; error: CancelErrorKey }> {
  const { error } = await (await untyped()).rpc("sc_cancel_receipt", { p_receipt: receiptId, p_reason: reason });
  return error ? { ok: false, error: cancelErrorKey(error.message) } : { ok: true };
}
