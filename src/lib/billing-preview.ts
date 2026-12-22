/**
 * What "Create" would bill for a period, worked out before anything is written: the same rules the
 * database uses. Every active student gets each switched-on fee of that kind for their grade, once;
 * one discount comes off (the rule with the highest priority, then the bigger one). Sums in cents.
 */
export type PreviewStudent = { enrollmentId: string; studentId: string; grade: string };
export type PreviewPlan = { id: string; grade: string | null; amount: number };
export type PreviewDiscount = { studentId: string; ruleName: string; pct: number | null; amount: number | null; priority: number };

export type BillingPreview = {
  bills: number;
  students: number;
  /** Students already billed for all of it: skipped. */
  already: number;
  /** Students whose grade has no fee of this kind. */
  noFee: number;
  full: number;
  off: number;
  total: number;
  /** Per discount rule: how many bills it touches and how much it takes off. */
  discounts: { ruleName: string; bills: number; off: number }[];
};

const cents = (n: number) => Math.round(n * 100);

/** What one rule takes off a fee, never more than the fee. */
export function discountCents(fee: number, d: { pct: number | null; amount: number | null }): number {
  const f = cents(fee);
  const off = d.pct !== null ? Math.round((f * Math.round(d.pct * 100)) / 10_000) : cents(d.amount ?? 0);
  return Math.min(f, Math.max(0, off));
}

/** `billed` holds "<enrollment>|<plan>" for bills that exist for this period. */
export function billingPreview(
  students: readonly PreviewStudent[],
  plans: readonly PreviewPlan[],
  discounts: readonly PreviewDiscount[],
  billed: ReadonlySet<string>,
): BillingPreview {
  const byStudent = new Map<string, PreviewDiscount[]>();
  for (const d of discounts) byStudent.set(d.studentId, [...(byStudent.get(d.studentId) ?? []), d]);
  const rules = new Map<string, { bills: number; off: number }>();
  let bills = 0;
  let billedStudents = 0;
  let already = 0;
  let noFee = 0;
  let full = 0;
  let off = 0;
  for (const s of students) {
    const due = plans.filter((p) => p.grade === null || p.grade === s.grade);
    const fresh = due.filter((p) => !billed.has(`${s.enrollmentId}|${p.id}`));
    if (due.length === 0) noFee += 1;
    else if (fresh.length === 0) already += 1;
    else billedStudents += 1;
    for (const p of fresh) {
      const best = (byStudent.get(s.studentId) ?? [])
        .map((d) => ({ d, off: discountCents(p.amount, d) }))
        .sort((a, b) => b.d.priority - a.d.priority || b.off - a.off || a.d.ruleName.localeCompare(b.d.ruleName))[0];
      bills += 1;
      full += cents(p.amount);
      if (best) {
        off += best.off;
        const r = rules.get(best.d.ruleName) ?? { bills: 0, off: 0 };
        rules.set(best.d.ruleName, { bills: r.bills + 1, off: r.off + best.off });
      }
    }
  }
  return {
    bills,
    students: billedStudents,
    already,
    noFee,
    full: full / 100,
    off: off / 100,
    total: (full - off) / 100,
    discounts: [...rules].map(([ruleName, r]) => ({ ruleName, bills: r.bills, off: r.off / 100 })).sort((a, b) => b.off - a.off),
  };
}
