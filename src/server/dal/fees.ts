import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toInvoiceDiscount } from "@/lib/discounts";
import { sumMoney } from "@/lib/money";
import { openingErrorKey, type OpeningEntry } from "@/lib/opening-balance";
import { readPages } from "@/lib/read-pages";
import type { OpenBill } from "@/lib/parent-messages";
import type { SlipBill } from "@/lib/fee-slips";
import { paidUpTo } from "@/lib/receipt-cancel";
import { createClient } from "@/lib/supabase/server";
import { listCancellations, listCancelledOfInvoices } from "./cancellations";

export type FeePlanDTO = { id: string; name: string; grade: string | null; period: string; amount: number; active: boolean };
export type ClassUnpaidDTO = {
  classId: string;
  classLabel: string;
  periodKey: string;
  students: number;
  unpaidStudents: number;
  owed: number;
};
export type InvoiceRowDTO = {
  invoiceId: string;
  rollNo: number | null;
  fullName: string;
  guardianPhone: string | null;
  description: string;
  amount: number;
  remaining: number;
  status: string;
};
export type InvoiceDetailDTO = InvoiceRowDTO & { classLabel: string; periodKey: string; classId: string };
export type ReceiptDTO = {
  receiptNo: number;
  amount: number;
  method: string;
  createdAt: string;
  fullName: string;
  classLabel: string;
  description: string;
  periodKey: string;
  invoiceId: string;
  /** Still owed on the invoice right after this payment. */
  remaining: number;
  /** When and why it was cancelled, or null. */
  cancelled: { at: string; reason: string } | null;
};

export async function listFeePlans(): Promise<FeePlanDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_fee_plans")
    .select("id, name, grade, period, amount, active")
    // The hidden fee that carries balances from before is not one the school bills.
    .eq("is_opening", false)
    .order("active", { ascending: false })
    .order("name");
  if (error) throw new Error("Could not load fee plans");
  return data.map((p) => ({ ...p, amount: Number(p.amount) }));
}

/** Changes a fee for the bills to come; bills already made keep their own amount and name. */
export async function updateFeePlan(id: string, change: { name: string; amount: number } | { active: boolean }): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_fee_plans").update(change).eq("id", id).eq("is_opening", false).select("id").maybeSingle();
  return !error && Boolean(data);
}

export async function createFeePlan(input: {
  name: string;
  grade: string | null;
  period: string;
  amount: number;
}): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.from("sc_fee_plans").insert(input);
  return { ok: !error };
}

/** Per class and period for one school year; `sc_unpaid_by_class` runs under RLS. */
export async function listUnpaidByClass(year: number): Promise<ClassUnpaidDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_unpaid_by_class")
    .select("class_id, grade, section, sort_order, period_key, students, unpaid_students, owed")
    .like("period_key", `${year}%`)
    .order("sort_order")
    .order("grade")
    .order("section");
  if (error) throw new Error("Could not load unpaid fees");
  return data.map((r) => ({
    classId: r.class_id!,
    classLabel: `${r.grade} ${r.section}`,
    periodKey: r.period_key!,
    students: r.students ?? 0,
    unpaidStudents: r.unpaid_students ?? 0,
    owed: Number(r.owed ?? 0),
  }));
}

export async function generateInvoices(input: {
  year: number;
  type: string;
  key: string;
}): Promise<{ ok: true; count: number } | { ok: false }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_generate_invoices", {
    p_academic_year: input.year,
    p_period: input.type,
    p_period_key: input.key,
  });
  return error ? { ok: false } : { ok: true, count: data };
}

export async function listClassInvoices(classId: string, periodKey: string): Promise<InvoiceRowDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_invoice_register")
    .select("invoice_id, roll_no, full_name, guardian_phone, description, amount, remaining, status")
    .eq("class_id", classId)
    .eq("period_key", periodKey)
    .order("roll_no");
  if (error) throw new Error("Could not load invoices");
  return data.map((r) => ({
    invoiceId: r.invoice_id,
    rollNo: r.roll_no,
    fullName: r.full_name,
    guardianPhone: r.guardian_phone,
    description: r.description,
    amount: Number(r.amount),
    remaining: Number(r.remaining),
    status: r.status,
  }));
}

/** Every bill of a class that still has something to pay, in any period of the school year. */
export async function listClassUnpaid(classId: string, year: number): Promise<SlipBill[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("sc_invoice_register")
        .select("invoice_id, student_id, roll_no, full_name, guardian_name, period_key, description, remaining, due_date")
        .eq("class_id", classId)
        .eq("academic_year", year)
        .gt("remaining", 0)
        .order("invoice_id")
        .range(from, to),
    5000,
  );
  return rows.map((r) => ({
    studentId: r.student_id,
    rollNo: r.roll_no,
    fullName: r.full_name,
    guardianName: r.guardian_name,
    periodKey: r.period_key,
    description: r.description,
    remaining: Number(r.remaining),
    dueDate: r.due_date,
  }));
}

/** Every open bill of the school year with the parent it goes to, for the reminders. */
export async function listOpenBillsWithParent(year: number): Promise<{ bills: OpenBill[]; capped: boolean }> {
  const supabase = await createClient();
  const { rows, capped } = await readPages(
    (from, to) =>
      supabase
        .from("sc_invoice_register")
        .select("invoice_id, student_id, full_name, grade, section, guardian_name, guardian_phone, remaining, due_date")
        .eq("academic_year", year)
        .gt("remaining", 0)
        .order("invoice_id")
        .range(from, to),
    20_000,
  );
  return {
    bills: rows.map((r) => ({
      studentId: r.student_id,
      fullName: r.full_name,
      classLabel: `${r.grade} ${r.section}`,
      guardianName: r.guardian_name,
      guardianPhone: r.guardian_phone,
      remaining: Number(r.remaining),
      dueDate: r.due_date,
    })),
    capped,
  };
}

export type InvoiceDiscount = { name: string; amount: number };

/**
 * The discount taken off one fee bill when it was made (snapshot on the bill), or null when there was none or
 * while the discount columns are not in the database yet (then every bill is shown as before).
 */
export async function getInvoiceDiscount(invoiceId: string): Promise<InvoiceDiscount | null> {
  // discount_amount / discount_rule_name are newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data, error } = await supabase
    .from("sc_fee_invoices")
    .select("discount_amount, discount_rule_name")
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") return null;
    throw new Error("Could not load the discount");
  }
  return toInvoiceDiscount(data as { discount_amount: number | string | null; discount_rule_name: string | null } | null);
}

export async function getInvoice(invoiceId: string): Promise<InvoiceDetailDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_invoice_register")
    .select("invoice_id, roll_no, full_name, guardian_phone, description, amount, remaining, status, grade, section, period_key, class_id")
    .eq("invoice_id", invoiceId)
    .maybeSingle();
  if (error) throw new Error("Could not load the invoice");
  if (!data) return null;
  return {
    invoiceId: data.invoice_id,
    rollNo: data.roll_no,
    fullName: data.full_name,
    guardianPhone: data.guardian_phone,
    description: data.description,
    amount: Number(data.amount),
    remaining: Number(data.remaining),
    status: data.status,
    classLabel: `${data.grade} ${data.section}`,
    periodKey: data.period_key,
    classId: data.class_id,
  };
}

export type ReminderResult =
  | { ok: true; queued: number; noPhone: number; alreadyToday: number }
  | { ok: false; reason: "forbidden" | "error" };

/**
 * Queue one fee-due SMS per unpaid invoice of a class and period (owner/manager only).
 * The database sends at most one reminder per invoice per day, so repeating is safe.
 */
export async function queueFeeReminders(classId: string, periodKey: string): Promise<ReminderResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_queue_fee_reminders", {
    p_class_id: classId,
    p_period_key: periodKey,
  });
  if (error) return { ok: false, reason: error.code === "42501" ? "forbidden" : "error" };
  const r = data as { queued: number; no_phone: number; already_today: number };
  return { ok: true, queued: r.queued, noPhone: r.no_phone, alreadyToday: r.already_today };
}

export type InvoiceReceiptDTO = { receiptId: string; receiptNo: number; amount: number; createdAt: string; cancelled: boolean };

/** Every receipt issued against one invoice, oldest first (for reprints). */
export async function listInvoiceReceipts(invoiceId: string): Promise<InvoiceReceiptDTO[]> {
  const supabase = await createClient();
  const [{ data, error }, cancelled] = await Promise.all([
    supabase
      .from("sc_receipt_details")
      .select("receipt_id, receipt_no, amount, created_at")
      .eq("invoice_id", invoiceId)
      .order("receipt_no"),
    listCancelledOfInvoices([invoiceId]),
  ]);
  if (error) throw new Error("Could not load the receipts");
  return data.map((r) => ({
    receiptId: r.receipt_id!,
    receiptNo: r.receipt_no!,
    amount: Number(r.amount),
    createdAt: r.created_at!,
    cancelled: cancelled.has(r.receipt_id!),
  }));
}

export async function getReceipt(receiptId: string): Promise<ReceiptDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_receipt_details")
    .select("receipt_no, amount, method, created_at, full_name, grade, section, description, period_key, invoice_id, invoice_amount")
    .eq("receipt_id", receiptId)
    .maybeSingle();
  if (error) throw new Error("Could not load the receipt");
  if (!data) return null;
  // A reprint shows what was still owed right after this payment, not today's balance.
  const [earlier, cancelled] = await Promise.all([listInvoiceReceipts(data.invoice_id!), listCancelledOfInvoices([data.invoice_id!])]);
  const cancelledAt = new Map([...cancelled].map(([id, c]) => [id, c.at]));
  const paidUpToHere = paidUpTo(earlier, cancelledAt, { receiptNo: data.receipt_no!, createdAt: data.created_at! });
  const cancellation = cancelled.get(receiptId);
  return {
    receiptNo: data.receipt_no!,
    amount: Number(data.amount),
    method: data.method!,
    createdAt: data.created_at!,
    fullName: data.full_name!,
    classLabel: `${data.grade} ${data.section}`,
    description: data.description!,
    periodKey: data.period_key!,
    invoiceId: data.invoice_id!,
    remaining: Math.max(0, sumMoney([Number(data.invoice_amount), -paidUpToHere])),
    cancelled: cancellation ? { at: cancellation.at, reason: cancellation.reason } : null,
  };
}

export type FamilyReceiptDTO = { receiptId: string; receiptNo: number; amount: number; method: string; createdAt: string; fullName: string; classLabel: string; description: string; periodKey: string; invoiceId: string; cancelled: boolean };

/** Several receipts by id, by number, for one slip. Ids of another school are simply not found. */
export async function listReceipts(ids: string[]): Promise<FamilyReceiptDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_receipt_details")
    .select("receipt_id, receipt_no, amount, method, created_at, full_name, grade, section, description, period_key, invoice_id")
    .in("receipt_id", ids)
    .order("receipt_no")
    .limit(ids.length);
  if (error) throw new Error("Could not load the receipts");
  const cancelled = await listCancelledOfInvoices([...new Set(data.map((r) => r.invoice_id!))]);
  return data.map((r) => ({
    receiptId: r.receipt_id!, receiptNo: r.receipt_no!, amount: Number(r.amount), method: r.method!, createdAt: r.created_at!, fullName: r.full_name!,
    classLabel: `${r.grade} ${r.section}`, description: r.description!, periodKey: r.period_key!, invoiceId: r.invoice_id!, cancelled: cancelled.has(r.receipt_id!),
  }));
}

/** The parent's phone for a bill, to send the receipt from the school's own phone; null when there is none or it cannot be read now. */
export async function getBillPhone(invoiceId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("sc_invoice_register").select("guardian_phone").eq("invoice_id", invoiceId).maybeSingle();
  return data?.guardian_phone ?? null;
}

/** The parent of the student on a bill, for paying the whole family at once; null when no parent is recorded. */
export async function getBillGuardian(invoiceId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data: bill } = await supabase.from("sc_invoice_register").select("student_id, academic_year").eq("invoice_id", invoiceId).maybeSingle();
  if (!bill) return null;
  const { data } = await supabase.from("sc_student_register").select("guardian_id").eq("student_id", bill.student_id).eq("academic_year", bill.academic_year).limit(1);
  return data?.[0]?.guardian_id ?? null;
}

export type CollectionRowDTO = {
  receiptNo: number;
  amount: number;
  method: string;
  createdAt: string;
  fullName: string;
  classLabel: string;
  description: string;
  /** Set on a line that takes a cancelled receipt out again: its amount is negative and this is why. */
  cancelReason: string | null;
};

/** Fee receipts given and cancelled in [from, to), newest first (at most 5000 of each). The amounts add up to the money kept. */
export async function listCollections(from: Date, to: Date): Promise<CollectionRowDTO[]> {
  const supabase = await createClient();
  const cancelled = listCancellations(from.toISOString(), to.toISOString());
  const { rows } = await readPages(
    (a, b) =>
      supabase
        .from("sc_receipt_details")
        .select("receipt_no, amount, method, created_at, full_name, grade, section, description")
        .gte("created_at", from.toISOString())
        .lt("created_at", to.toISOString())
        .order("created_at", { ascending: false })
        .order("receipt_id")
        .range(a, b),
    5000,
  );
  const given: CollectionRowDTO[] = rows.map((r) => ({
    receiptNo: r.receipt_no,
    amount: Number(r.amount),
    method: r.method,
    createdAt: r.created_at,
    fullName: r.full_name,
    classLabel: `${r.grade} ${r.section}`,
    description: r.description,
    cancelReason: null,
  }));
  const taken: CollectionRowDTO[] = (await cancelled).map((c) => ({
    receiptNo: c.receiptNo, amount: -c.amount, method: c.method, createdAt: c.at, fullName: c.fullName, classLabel: c.classLabel, description: c.description, cancelReason: c.reason,
  }));
  return [...given, ...taken].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Balances from before for these enrollments (one class) in the school year (owner/manager; RLS keeps it in the school). */
export async function listOpeningEntries(enrollmentIds: string[], year: number): Promise<OpeningEntry[]> {
  if (enrollmentIds.length === 0) return [];
  const supabase = await createClient();
  const plan = await supabase.from("sc_fee_plans").select("id").eq("is_opening", true).maybeSingle();
  if (plan.error) throw new Error("Could not load balances from before");
  if (!plan.data) return [];
  const invoices = await supabase
    .from("sc_fee_invoices")
    .select("id, enrollment_id")
    .eq("fee_plan_id", plan.data.id)
    .eq("period_key", String(year))
    .in("enrollment_id", enrollmentIds);
  if (invoices.error) throw new Error("Could not load balances from before");
  if (invoices.data.length === 0) return [];
  const register = await supabase
    .from("sc_invoice_register")
    .select("invoice_id, enrollment_id, amount, remaining")
    .in(
      "invoice_id",
      invoices.data.map((r) => r.id),
    );
  if (register.error) throw new Error("Could not load balances from before");
  return register.data.map((r) => ({ enrollmentId: r.enrollment_id, amount: Number(r.amount), remaining: Number(r.remaining) }));
}

export type OpeningResult = { ok: true } | { ok: false; error: ReturnType<typeof openingErrorKey> };

/** Adds one student's balance from before; the database allows owner/manager and one per student per year. */
export async function addOpeningBalance(enrollmentId: string, amount: number, note: string | null): Promise<OpeningResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("sc_add_opening_balance", { p_enrollment: enrollmentId, p_amount: amount, p_note: note as string });
  return error ? { ok: false, error: openingErrorKey(error.message) } : { ok: true };
}
