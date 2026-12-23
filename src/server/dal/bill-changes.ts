import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BILL_CHANGE_COLUMNS, billErrorKey, cancelledBills, MAX_BILLS, type BillChange, type BillChangeRow, type BillErrorKey } from "@/lib/bill-change";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

// Not in the generated types until the bill changes are on the live database; before that nothing here is shown.
const untyped = async () => (await createClient()) as unknown as SupabaseClient;

/** Whether this database can correct a bill. */
export const canChangeBills = cache(async (): Promise<boolean> => {
  const { error } = await (await untyped()).from("sc_bill_changes").select("id").limit(1);
  return !error;
});

async function changesOf(invoiceIds: readonly string[]): Promise<BillChangeRow[]> {
  if (invoiceIds.length === 0 || !(await canChangeBills())) return [];
  const db = await untyped();
  return readByIds<BillChangeRow>(invoiceIds, (some, a, b) =>
    db.from("sc_bill_changes").select(BILL_CHANGE_COLUMNS).in("invoice_id", some).order("created_at", { ascending: false }).order("id").range(a, b) as unknown as PromiseLike<{ data: BillChangeRow[] | null; error: { message: string } | null }>,
  );
}

/** The cancelled ones among these bills. */
export const listCancelledBills = async (invoiceIds: readonly string[]): Promise<Set<string>> => cancelledBills(await changesOf(invoiceIds));

export type BillChangeDTO = { from: number; to: number; cancelled: boolean; reason: string; by: string | null; at: string };
/** Every correction of one bill, newest first. */
export async function listBillChanges(invoiceId: string): Promise<BillChangeDTO[]> {
  return (await changesOf([invoiceId])).map((r) => ({
    from: Number(r.old_amount), to: Number(r.new_amount), cancelled: r.change === "cancel", reason: r.reason, by: r.created_by_name, at: r.created_at,
  }));
}

export type BillDTO = { id: string; fullName: string; classLabel: string; description: string; periodKey: string; amount: number; discount: number; paid: number; dueDate: string | null };
const COLUMNS =
  "id, amount, paid, discount_amount, period_key, description, due_date, sc_enrollments!inner(student_id, sc_students(full_name), sc_classes(grade, section))";
type Row = {
  id: string; amount: number; paid: number; discount_amount: number; period_key: string; description: string; due_date: string | null;
  sc_enrollments: { student_id: string; sc_students: { full_name: string } | null; sc_classes: { grade: string; section: string } | null };
};
const toBill = (r: Row): BillDTO => ({
  id: r.id, fullName: r.sc_enrollments.sc_students?.full_name ?? "", classLabel: r.sc_enrollments.sc_classes ? `${r.sc_enrollments.sc_classes.grade} ${r.sc_enrollments.sc_classes.section}` : "",
  description: r.description, periodKey: r.period_key, amount: Number(r.amount), discount: Number(r.discount_amount), paid: Number(r.paid), dueDate: r.due_date,
});

export async function getBill(id: string): Promise<BillDTO | null> {
  const { data, error } = await (await untyped()).from("sc_fee_invoices").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load the bill");
  return data ? toBill(data as unknown as Row) : null;
}

/** The bills of one student with something still to pay, the oldest period first. */
export async function listOpenBills(studentId: string): Promise<BillDTO[]> {
  const db = await untyped();
  const { rows } = await readPages<Row>(
    (a, b) =>
      db.from("sc_fee_invoices").select(COLUMNS).eq("sc_enrollments.student_id", studentId).in("status", ["unpaid", "partial"]).order("period_key").order("id").range(a, b) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
    MAX_BILLS,
  );
  return rows.map(toBill);
}

/** Every bill of one fee for one period, without the cancelled ones: a new price leaves those alone. */
export async function listPlanBills(planId: string, periodKey: string): Promise<{ bills: BillDTO[]; capped: boolean }> {
  const db = await untyped();
  const { rows, capped } = await readPages<Row>(
    (a, b) => db.from("sc_fee_invoices").select(COLUMNS).eq("fee_plan_id", planId).eq("period_key", periodKey).order("id").range(a, b) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
    MAX_BILLS,
  );
  const gone = await listCancelledBills(rows.map((r) => r.id));
  return { bills: rows.filter((r) => !gone.has(r.id)).map(toBill), capped };
}

/** The periods one fee has been billed for, newest first, with how many bills each has. */
export async function listPlanPeriods(planId: string): Promise<{ periodKey: string; bills: number }[]> {
  const db = await untyped();
  const { rows } = await readPages<{ period_key: string }>(
    (a, b) => db.from("sc_fee_invoices").select("id, period_key").eq("fee_plan_id", planId).order("id").range(a, b) as unknown as PromiseLike<{ data: { period_key: string }[] | null; error: { message: string } | null }>,
    50_000,
  );
  const count = new Map<string, number>();
  for (const r of rows) count.set(r.period_key, (count.get(r.period_key) ?? 0) + 1);
  return [...count].map(([periodKey, bills]) => ({ periodKey, bills })).sort((a, b) => b.periodKey.localeCompare(a.periodKey));
}

export async function changeBills(input: { bills: string[]; change: BillChange; amount: number | null; reason: string }): Promise<{ ok: true; changed: number; kept: number; same: number } | { ok: false; error: BillErrorKey }> {
  const { data, error } = await (await untyped()).rpc("sc_change_bills", { p_invoices: input.bills, p_change: input.change, p_reason: input.reason, ...(input.amount === null ? {} : { p_amount: input.amount }) });
  if (error) return { ok: false, error: billErrorKey(error.message) };
  const r = (data ?? {}) as { changed?: number; kept?: number; same?: number };
  return { ok: true, changed: r.changed ?? 0, kept: r.kept ?? 0, same: r.same ?? 0 };
}
