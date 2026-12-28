"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addOpeningBalance, createFeePlan, generateInvoices, queueFeeReminders, updateFeePlan } from "@/server/dal/fees";
import type { BillingPreview } from "@/lib/billing-preview";
import { getBillingPreview } from "@/server/dal/billing-preview";
import { getSession } from "@/server/dal/session";
import { cancelReceipt } from "@/server/dal/cancellations";
import { billDueSchema, cancelReceiptSchema, feePlanEditSchema, feePlanSchema, formToObject, generateSchema, openingBalanceSchema, reminderSchema } from "@/server/validation";
import type { FormState } from "./auth";
import { plainNumber } from "@/lib/galmee/typed-number";

export async function addFeePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };

  const parsed = feePlanSchema.safeParse(formToObject(formData, ["name", "grade", "period", "amount"]));
  if (!parsed.success) return { error: "errorPlan" };

  const { ok } = await createFeePlan({ ...parsed.data, grade: parsed.data.grade || null });
  if (!ok) return { error: "errorSave" };
  revalidatePath("/fees", "layout");
  return { info: "planAdded" };
}

/** Owner or manager: a new name or amount for the bills to come. */
export async function editFeePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const parsed = feePlanEditSchema.safeParse(formToObject(formData, ["id", "name", "amount"]));
  if (!parsed.success) return { error: "errorPlan" };
  const { id, name, amount } = parsed.data;
  if (!(await updateFeePlan(id, { name, amount }))) return { error: "errorSave" };
  revalidatePath("/fees", "layout");
  return { info: "planSaved" };
}

/** Owner or manager: stop billing a fee, or start again. */
export async function toggleFeePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const id = feePlanEditSchema.shape.id.safeParse(formData.get("id"));
  if (!id.success || !(await updateFeePlan(id.data, { active: formData.get("active") === "1" }))) return { error: "errorSave" };
  revalidatePath("/fees", "layout");
  return undefined;
}

export async function generateInvoicesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };

  const parsed = generateSchema.safeParse(formToObject(formData, ["period"]));
  const due = billDueSchema.safeParse(formData.get("due"));
  if (!parsed.success || !due.success) return { error: "errorSave" };

  const result = await generateInvoices({ ...parsed.data.period, due: due.data });
  if (!result.ok) return { error: "errorSave" };
  revalidatePath("/fees", "layout");
  redirect(`/fees?period=${parsed.data.period.key}&generated=${result.count}`);
}

/** Owner or manager: what creating the bills would do. Writes nothing. */
export async function previewInvoicesAction(period: unknown): Promise<{ ok: true; preview: BillingPreview } | { ok: false; error: "errorRole" | "errorPreview" }> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { ok: false, error: "errorRole" };
  const parsed = generateSchema.safeParse({ period });
  if (!parsed.success) return { ok: false, error: "errorPreview" };
  try {
    return { ok: true, preview: await getBillingPreview(parsed.data.period) };
  } catch {
    return { ok: false, error: "errorPreview" };
  }
}

export type ReminderState =
  | { error: string }
  | { queued: number; noPhone: number; alreadyToday: number }
  | undefined;

export async function sendRemindersAction(_prev: ReminderState, formData: FormData): Promise<ReminderState> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return { error: "errorRole" };

  const parsed = reminderSchema.safeParse(formToObject(formData, ["classId", "period"]));
  if (!parsed.success) return { error: "errorSave" };

  const result = await queueFeeReminders(parsed.data.classId, parsed.data.period);
  if (!result.ok) return { error: result.reason === "forbidden" ? "errorRole" : "errorReminders" };
  return { queued: result.queued, noPhone: result.noPhone, alreadyToday: result.alreadyToday };
}

/** Owner or manager: one student's balance from before (once per student per school year). */
export async function addOpeningBalanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const raw = formToObject(formData, ["enrollmentId", "amount", "note"]);
  // "1,200.50" as people write it on paper.
  const parsed = openingBalanceSchema.safeParse({ ...raw, amount: plainNumber(String(raw.amount).trim()) });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "note" ? "errorNote" : field === "amount" ? "errorAmount" : "errorSave" };
  }
  const result = await addOpeningBalance(parsed.data.enrollmentId, parsed.data.amount, parsed.data.note);
  if (!result.ok) return { error: result.error };
  revalidatePath("/fees", "layout");
  return { info: "saved" };
}

/** Owner or manager: takes back a payment recorded by mistake. The database checks the role again. */
export async function cancelReceiptAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "cancelErrorRole" };
  const parsed = cancelReceiptSchema.safeParse(formToObject(formData, ["receipt", "reason"]));
  if (!parsed.success) return { error: "cancelErrorReason" };
  const result = await cancelReceipt(parsed.data.receipt, parsed.data.reason);
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return undefined;
}
