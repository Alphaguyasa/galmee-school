"use server";

import { revalidatePath } from "next/cache";
import { changeBills, listPlanBills } from "@/server/dal/bill-changes";
import { getSession } from "@/server/dal/session";
import { billChangeSchema, formToObject } from "@/server/validation";
import type { FormState } from "./auth";

/** Owner or manager: corrects or cancels fee bills already made. The database checks the role again and writes it down. */
export async function changeBillsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "billErrorRole" };
  const parsed = billChangeSchema.safeParse({ ...formToObject(formData, ["change", "amount", "reason", "plan", "period"]), bills: formData.getAll("bill") });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "amount" ? "billErrorAmount" : field === "reason" ? "billErrorReason" : "billErrorChoose" };
  }
  const { change, amount, reason, plan, period, bills } = parsed.data;
  // A whole month is looked up here again: bills made since the page was opened are corrected too.
  const ids = plan && period ? (await listPlanBills(plan, period)).bills.map((b) => b.id) : bills;
  if (ids.length === 0) return { error: "billErrorChoose" };
  const result = await changeBills({ bills: ids, change, amount: change === "cancel" ? null : amount, reason });
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { info: change === "cancel" ? "billsCancelled" : "billsChanged", values: { count: result.changed, kept: result.kept } };
}
