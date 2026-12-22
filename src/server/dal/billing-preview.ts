import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { billingPreview, type BillingPreview, type PreviewDiscount } from "@/lib/billing-preview";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

const CAP = 50_000;

/** What creating the bills of this period would do, read with the caller's rights; nothing is written. */
export async function getBillingPreview(input: { year: number; type: string; key: string }): Promise<BillingPreview> {
  const supabase = await createClient();
  // sc_student_discounts is newer than the generated types.
  const loose = supabase as unknown as SupabaseClient;
  const [students, plans, discounts, billed] = await Promise.all([
    readPages(
      (from, to) =>
        supabase
          .from("sc_student_register")
          .select("enrollment_id, student_id, grade")
          .eq("academic_year", input.year)
          .eq("status", "active")
          .order("enrollment_id")
          .range(from, to),
      CAP,
    ),
    supabase.from("sc_fee_plans").select("id, grade, amount").eq("active", true).eq("period", input.type),
    readPages<{ student_id: string; sc_discount_rules: { name: string; pct: number | null; amount: number | null; priority: number; active: boolean } | null }>(
      (from, to) =>
        loose
          .from("sc_student_discounts")
          .select("student_id, sc_discount_rules(name, pct, amount, priority, active)")
          .eq("active", true)
          .eq("excluded", false)
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: never[] | null; error: { message: string } | null }>,
      CAP,
    ),
    readPages(
      (from, to) => supabase.from("sc_fee_invoices").select("enrollment_id, fee_plan_id").eq("period_key", input.key).order("id").range(from, to),
      CAP,
    ),
  ]);
  if (plans.error) throw new Error("Could not load fee plans");
  const given: PreviewDiscount[] = discounts.rows.flatMap((d) => {
    const r = d.sc_discount_rules;
    return r?.active
      ? [{ studentId: d.student_id, ruleName: r.name, pct: r.pct === null ? null : Number(r.pct), amount: r.amount === null ? null : Number(r.amount), priority: r.priority }]
      : [];
  });
  return billingPreview(
    students.rows.map((s) => ({ enrollmentId: s.enrollment_id, studentId: s.student_id, grade: s.grade })),
    plans.data.map((p) => ({ id: p.id, grade: p.grade, amount: Number(p.amount) })),
    given,
    new Set(billed.rows.map((b) => `${b.enrollment_id}|${b.fee_plan_id}`)),
  );
}
