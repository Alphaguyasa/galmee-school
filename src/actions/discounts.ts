"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageDiscounts, parseRuleInput } from "@/lib/discounts";
import { refreshSiblingDiscounts, saveDiscountRule, toggleDiscountRule } from "@/server/dal/discounts";
import { getSession } from "@/server/dal/session";
import type { FormState } from "./auth";

const idSchema = z.string().uuid();

/** Owner or manager: add a discount rule. */
export async function saveDiscountRuleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) return { error: "errorRole" };
  const parsed = parseRuleInput({
    name: formData.get("name"),
    kind: formData.get("kind"),
    type: formData.get("type"),
    value: formData.get("value"),
    priority: formData.get("priority") ?? undefined,
  });
  if (!parsed.ok) return { error: parsed.error };
  const result = await saveDiscountRule(null, parsed.rule);
  if (!result.ok) return { error: result.error };
  revalidatePath("/fees/discounts");
  return { info: "ruleSaved" };
}

/** Owner or manager: switch a rule on or off (bills already made keep their discount). */
export async function toggleDiscountRuleAction(formData: FormData): Promise<void> {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) return;
  const id = idSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "1" && active !== "0")) return;
  await toggleDiscountRule(id.data, active === "1");
  revalidatePath("/fees/discounts");
}

/** Owner or manager: find brothers and sisters again (the child in the highest class pays in full). */
export async function refreshSiblingsAction(): Promise<FormState> {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) return { error: "errorRole" };
  const result = await refreshSiblingDiscounts();
  if (!result.ok) return { error: result.error };
  revalidatePath("/fees/discounts");
  if (!result.result.rule) return { info: "siblingsNoRule", values: { removed: result.result.removed } };
  return { info: "siblingsDone", values: { added: result.result.added, removed: result.result.removed, excluded: result.result.excluded } };
}
