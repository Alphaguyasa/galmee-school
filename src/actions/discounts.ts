"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageDiscounts, parseRuleInput } from "@/lib/discounts";
import { assignDiscount, refreshSiblingDiscounts, removeDiscount, saveDiscountRule, toggleDiscountRule } from "@/server/dal/discounts";
import { getSession } from "@/server/dal/session";
import type { FormState } from "./auth";
import { getTranslations } from "next-intl/server";
import type { TapAnswer } from "@/components/galmee/tap-form";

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
export async function toggleDiscountRuleAction(formData: FormData): Promise<TapAnswer> {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) return;
  const id = idSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "1" && active !== "0")) return;
  const result = await toggleDiscountRule(id.data, active === "1");
  revalidatePath("/fees/discounts");
  return result.ok ? undefined : { error: (await getTranslations("discounts"))(result.error) };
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

const assignSchema = z.object({
  student: z.string().uuid(),
  rule: z.string().uuid(),
  note: z.string().trim().max(200),
});

/** Owner or manager: give a student a discount by hand (scholarships and sponsors need a note). */
export async function assignDiscountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) return { error: "errorRole" };
  const parsed = assignSchema.safeParse({ student: formData.get("student"), rule: formData.get("rule"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { error: "errorPick" };
  const result = await assignDiscount(parsed.data.student, parsed.data.rule, parsed.data.note || null);
  if (!result.ok) return { error: result.error };
  revalidatePath("/fees/discounts");
  return { info: "assigned" };
}

/** Owner or manager: take a discount away (a brothers-and-sisters one stays away when siblings are checked again). */
export async function removeDiscountAction(formData: FormData): Promise<TapAnswer> {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) return;
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  const result = await removeDiscount(id.data);
  revalidatePath("/fees/discounts");
  return result.ok ? undefined : { error: (await getTranslations("discounts"))(result.error) };
}
