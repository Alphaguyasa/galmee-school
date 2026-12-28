import "server-only";
import { discountErrorKey, isDiscountKind, parseSiblingRefresh, type DiscountRule, type RuleInput, type SiblingRefresh } from "@/lib/discounts";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

const MISSING = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);

/** The rules and how many students have each, or null while the discount tables are not in the database yet. */
export async function listDiscountRules(): Promise<DiscountRule[] | null> {
  const supabase = await createClient();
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
  const { rows: given } = await readPages(
    (from, to) => supabase.from("sc_student_discounts").select("rule_id").eq("active", true).order("id").range(from, to),
    20_000,
  );
  for (const g of given) counts.set(g.rule_id, (counts.get(g.rule_id) ?? 0) + 1);
  return data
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
  const supabase = await createClient();
  const { error } = await supabase.rpc("sc_save_discount_rule", {
    // Null is a new rule, and a rule has either a percent or an amount; the generated types leave the nulls out.
    p_id: id as string,
    p_name: rule.name,
    p_kind: rule.kind,
    p_pct: rule.pct as number,
    p_amount: rule.amount as number,
    p_priority: rule.priority,
  });
  return error ? { ok: false, error: discountErrorKey(error.message) } : { ok: true };
}

export async function toggleDiscountRule(id: string, active: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("sc_toggle_discount_rule", { p_id: id, p_active: active });
  return error ? { ok: false, error: discountErrorKey(error.message) } : { ok: true };
}

export async function refreshSiblingDiscounts(): Promise<{ ok: true; result: SiblingRefresh } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_refresh_sibling_discounts");
  if (error) return { ok: false, error: discountErrorKey(error.message) };
  const result = parseSiblingRefresh(data);
  return result ? { ok: true, result } : { ok: false, error: "errorSave" };
}

export type DiscountHolder = {
  id: string;
  studentId: string;
  studentName: string;
  classLabel: string;
  sortOrder: number;
  ruleName: string;
  source: "manual" | "auto_sibling";
  note: string | null;
};
export type StudentOption = { id: string; name: string; classLabel: string; sortOrder: number };

/** Active students of this school year, for the "give a discount" picker (class order, then name). */
export async function listStudentOptions(year: number): Promise<StudentOption[]> {
  const supabase = await createClient();
  const out: StudentOption[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await supabase
      .from("sc_student_register")
      .select("student_id, full_name, grade, section, sort_order")
      .eq("academic_year", year)
      .eq("status", "active")
      .order("student_id")
      .range(from, from + 999);
    if (error) throw new Error("Could not load the register");
    out.push(...data.map((r) => ({ id: r.student_id, name: r.full_name, classLabel: `${r.grade} ${r.section}`, sortOrder: r.sort_order })));
    if (data.length < 1000) break;
  }
  return out.sort((a, b) => a.sortOrder - b.sortOrder || a.classLabel.localeCompare(b.classLabel) || a.name.localeCompare(b.name));
}

/** Students who have a discount now (active), with their class this year. */
export async function listDiscountHolders(students: StudentOption[], rules: DiscountRule[]): Promise<DiscountHolder[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("sc_student_discounts").select("id, student_id, rule_id, source, note").eq("active", true).order("id").range(from, to),
    20_000,
  );
  const byId = new Map(students.map((s) => [s.id, s]));
  const ruleName = new Map(rules.map((r) => [r.id, r.name]));
  return rows
    .flatMap((r) => {
      const s = byId.get(r.student_id);
      const name = ruleName.get(r.rule_id);
      if (!s || !name) return [];
      return [{
        id: r.id,
        studentId: r.student_id,
        studentName: s.name,
        classLabel: s.classLabel,
        sortOrder: s.sortOrder,
        ruleName: name,
        source: r.source === "auto_sibling" ? ("auto_sibling" as const) : ("manual" as const),
        note: r.note,
      }];
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.studentName.localeCompare(b.studentName));
}

export async function assignDiscount(studentId: string, ruleId: string, note: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("sc_assign_discount", { p_student: studentId, p_rule: ruleId, p_note: note as string });
  return error ? { ok: false, error: discountErrorKey(error.message) } : { ok: true };
}

export async function removeDiscount(assignmentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("sc_remove_discount", { p_assignment: assignmentId });
  return error ? { ok: false, error: discountErrorKey(error.message) } : { ok: true };
}
