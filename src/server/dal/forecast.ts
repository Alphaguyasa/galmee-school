import "server-only";
import type { ForecastInvoice, ForecastReceipt } from "@/lib/fee-forecast";
import { createClient } from "@/lib/supabase/server";
import { listCancellations } from "./cancellations";

const PAGE = 1000;
const MAX_ROWS = 30_000;

/** Addis Ababa calendar day of a timestamp (UTC+3, no daylight saving). */
function addisDay(iso: string): string {
  return new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Family key: the guardian's phone (digits only), else the student. */
function familyKey(phone: string | null, studentId: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? `p:${digits.slice(-9)}` : `s:${studentId}`;
}

/**
 * Invoices of this school year and the one before, and their receipts, for the fee forecast. Owner and manager
 * only (the page checks; RLS keeps everything inside the school).
 */
export async function getForecastInputs(year: number): Promise<{ invoices: ForecastInvoice[]; receipts: ForecastReceipt[] }> {
  const supabase = await createClient();
  const invoices: ForecastInvoice[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .from("sc_invoice_register")
      .select("invoice_id, amount, paid, due_date, student_id, full_name, guardian_name, guardian_phone")
      .in("academic_year", [year - 1, year])
      .order("invoice_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load invoices");
    for (const r of data) {
      invoices.push({
        id: r.invoice_id,
        family: familyKey(r.guardian_phone, r.student_id),
        familyName: r.guardian_name ?? r.full_name,
        phone: r.guardian_phone,
        student: r.student_id,
        amount: Number(r.amount),
        paid: Number(r.paid),
        dueDate: r.due_date,
      });
    }
    if (data.length < PAGE) break;
  }

  const ids = new Set(invoices.map((i) => i.id));
  const since = new Date(Date.now() - 2 * 366 * 86_400_000).toISOString();
  const receipts: (ForecastReceipt & { id: string })[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .from("sc_receipt_details")
      .select("receipt_id, invoice_id, amount, created_at")
      .gte("created_at", since)
      .order("receipt_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load receipts");
    for (const r of data) {
      if (ids.has(r.invoice_id)) receipts.push({ id: r.receipt_id, invoiceId: r.invoice_id, amount: Number(r.amount), day: addisDay(r.created_at) });
    }
    if (data.length < PAGE) break;
  }
  // A cancelled receipt was never money: it must not teach the forecast how families pay.
  const cancelled = new Set((await listCancellations(since, new Date(Date.now() + 86_400_000).toISOString())).map((c) => c.receiptId));
  return { invoices, receipts: receipts.filter((r) => !cancelled.has(r.id)).map(({ invoiceId, amount, day }) => ({ invoiceId, amount, day })) };
}
