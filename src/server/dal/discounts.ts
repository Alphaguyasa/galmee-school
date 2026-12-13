import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { discountErrorKey, isDiscountKind, parseSiblingRefresh, type DiscountRule, type RuleInput, type SiblingRefresh } from "@/lib/discounts";
import { createClient } from "@/lib/supabase/server";

// sc_discount_rules / sc_student_discounts are newer than the generated types.
async function db(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

const MISSING = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);

/** The rules and how many students have each, or null while the discount tables are not in the database yet. */
export async function listDiscountRules(): Promise<DiscountRule[] | null> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("sc_discount_rules")
    .select("id, name, kind, pct, amount, priority, active")
    .order("active", { ascending: false })
    .order("priority", { ascending: false })
    .order("name");
  if (error) {
    if (MISSING.has(error.code)) return null;
    throw new Error("Could not load discounts");
  }
  const counts = new Map<string, number>();
  const { data: given, error: givenError } = await supabase
    .from("sc_student_discounts")
    .select("rule_id")
    .eq("active", true)
    .limit(20_000);
  if (givenError) throw new Error("Could not load discounts");
  for (const g of given as { rule_id: string }[]) counts.set(g.rule_id, (counts.get(g.rule_id) ?? 0) + 1);
  return (data as { id: string; name: string; kind: string; pct: number | null; amount: number | null; priority: number; active: boolean }[])
    .filter((r) => isDiscountKind(r.kind))
    .map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind as DiscountRule["kind"],
      pct: r.pct === null ? null : Number(r.pct),
      amount: r.amount === null ? null : Number(r.amount),
      priority: r.priority,
      active: r.active,
      students: counts.get(r.id) ?? 0,
    }));
}

export async function saveDiscountRule(id: string | null, rule: RuleInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await db();
  const { error } = await supabase.rpc("sc_save_discount_rule", {
    p_id: id,
    p_name: rule.name,
    p_kind: rule.kind,
    p_pct: rule.pct,
    p_amount: rule.amount,
    p_priority: rule.priority,
  });
  return error ? { ok: false, error: discountErrorKey(error.message) } : { ok: true };
}

export async function toggleDiscountRule(id: string, active: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await db();
  const { error } = await supabase.rpc("sc_toggle_discount_rule", { p_id: id, p_active: active });
  return error ? { ok: false, error: discountErrorKey(error.message) } : { ok: true };
}

export async function refreshSiblingDiscounts(): Promise<{ ok: true; result: SiblingRefresh } | { ok: false; error: string }> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("sc_refresh_sibling_discounts");
  if (error) return { ok: false, error: discountErrorKey(error.message) };
  const result = parseSiblingRefresh(data);
  return result ? { ok: true, result } : { ok: false, error: "errorSave" };
}
