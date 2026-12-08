"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addOpeningBalance, createFeePlan, generateInvoices, queueFeeReminders } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { feePlanSchema, formToObject, generateSchema, openingBalanceSchema, reminderSchema } from "@/server/validation";
import type { FormState } from "./auth";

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

export async function generateInvoicesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };

  const parsed = generateSchema.safeParse(formToObject(formData, ["period"]));
  if (!parsed.success) return { error: "errorSave" };

  const result = await generateInvoices(parsed.data.period);
  if (!result.ok) return { error: "errorSave" };
  revalidatePath("/fees", "layout");
  redirect(`/fees?period=${parsed.data.period.key}&generated=${result.count}`);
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
  const parsed = openingBalanceSchema.safeParse({ ...raw, amount: String(raw.amount).replace(/[,\s]/g, "") });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "note" ? "errorNote" : field === "amount" ? "errorAmount" : "errorSave" };
  }
  const result = await addOpeningBalance(parsed.data.enrollmentId, parsed.data.amount, parsed.data.note);
  if (!result.ok) return { error: result.error };
  revalidatePath("/fees", "layout");
  return { info: "saved" };
}
