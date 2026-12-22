import { describe, expect, it } from "vitest";
import { billingPreview, discountCents, type PreviewDiscount } from "./billing-preview";

const student = (n: number, grade = "5") => ({ enrollmentId: `e${n}`, studentId: `s${n}`, grade });
const sibling = (n: number, over: Partial<PreviewDiscount> = {}): PreviewDiscount => ({ studentId: `s${n}`, ruleName: "Brothers and sisters", pct: 20, amount: null, priority: 10, ...over });

describe("discountCents", () => {
  it("rounds a percentage to the cent and never takes more than the fee", () => {
    expect(discountCents(1000, { pct: 33.33, amount: null })).toBe(33330);
    expect(discountCents(99.99, { pct: 50, amount: null })).toBe(5000);
    expect(discountCents(500, { pct: null, amount: 800 })).toBe(50000);
    expect(discountCents(500, { pct: 100, amount: null })).toBe(50000);
  });
});

describe("billingPreview", () => {
  const plans = [{ id: "monthly5", grade: "5", amount: 1500 }, { id: "bus", grade: null, amount: 300 }];
  it("bills each fee of the student's grade and of every grade, less one discount", () => {
    const p = billingPreview([student(1), student(2), student(3, "6")], plans, [sibling(2)], new Set());
    expect(p).toMatchObject({ bills: 5, students: 3, full: 3900, off: 360, total: 3540, noFee: 0, already: 0 });
    expect(p.discounts).toEqual([{ ruleName: "Brothers and sisters", bills: 2, off: 360 }]);
  });
  it("picks the rule with the higher priority, not the bigger one, and the bigger one on a tie", () => {
    const staff = sibling(1, { ruleName: "Staff child", pct: 10, priority: 50 });
    expect(billingPreview([student(1)], [plans[0]], [sibling(1), staff], new Set()).off).toBe(150);
    expect(billingPreview([student(1)], [plans[0]], [sibling(1), { ...staff, priority: 10 }], new Set()).off).toBe(300);
  });
  it("skips bills that exist, and counts students done or without a fee", () => {
    const p = billingPreview([student(1), student(2), student(3, "KG")], [plans[0]], [], new Set(["e1|monthly5"]));
    expect(p).toMatchObject({ bills: 1, students: 1, already: 1, noFee: 1, total: 1500 });
  });
  it("comes to the same money as the database for a school of 120 (figures from sc_generate_invoices)", () => {
    const fees: [string, number][] = [["KG", 600], ["Grade 1", 700], ["Grade 2", 700], ["Grade 3", 750], ["Grade 4", 800], ["Grade 5", 800]];
    // grade, how many: full price, brothers and sisters 12.5% (priority 10), fixed 133.33 (priority 50), both
    const groups: [string, number, number, number, number][] = [
      ["KG", 16, 4, 0, 0], ["Grade 1", 16, 3, 0, 1], ["Grade 2", 14, 4, 2, 0], ["Grade 3", 15, 2, 1, 2], ["Grade 4", 16, 4, 0, 0], ["Grade 5", 19, 0, 1, 0],
    ];
    const students: { enrollmentId: string; studentId: string; grade: string }[] = [];
    const given: PreviewDiscount[] = [];
    const add = (grade: string, sib: boolean, fixed: boolean) => {
      const n = students.length;
      students.push(student(n, grade));
      if (sib) given.push(sibling(n, { pct: 12.5 }));
      if (fixed) given.push(sibling(n, { ruleName: "Fixed", pct: null, amount: 133.33, priority: 50 }));
    };
    for (const [grade, none, sib, fixed, both] of groups) {
      for (let i = 0; i < none; i++) add(grade, false, false);
      for (let i = 0; i < sib; i++) add(grade, true, false);
      for (let i = 0; i < fixed; i++) add(grade, false, true);
      for (let i = 0; i < both; i++) add(grade, true, true);
    }
    const p = billingPreview(students, fees.map(([grade, amount]) => ({ id: grade, grade, amount })), given, new Set());
    expect(p).toMatchObject({ bills: 120, total: 84566.69, off: 2433.31 });
  });
});
