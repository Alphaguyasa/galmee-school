import { describe, expect, it } from "vitest";
import { attendanceSummary, feeSummary, orderInvoices, termLines, type ProfileInvoice } from "./student-profile";

const inv = (periodKey: string, amount: number, paid: number, dueDate: string | null = null): ProfileInvoice =>
  ({ invoiceId: periodKey, periodKey, amount, paid, remaining: amount - paid, status: paid >= amount ? "paid" : paid > 0 ? "partial" : "unpaid", dueDate });

describe("student profile", () => {
  const invoices = [inv("2019-01", 1500, 1500, "2026-09-20"), inv("2019-02", 1500, 500, "2026-10-20"), inv("2019-03", 1500, 0, "2026-12-30")];

  it("adds up what was billed, paid and is still owed, and counts overdue bills", () => {
    expect(feeSummary(invoices, "2026-12-15")).toEqual({ owed: 2500, paid: 2000, billed: 4500, overdue: 1, open: 2 });
    expect(feeSummary([], "2026-12-15")).toEqual({ owed: 0, paid: 0, billed: 0, overdue: 0, open: 0 });
  });

  it("lists the newest bill first", () => {
    expect(orderInvoices(invoices).map((i) => i.periodKey)).toEqual(["2019-03", "2019-02", "2019-01"]);
  });

  it("counts marked days in the window, with the last absence", () => {
    const marks = [
      { day: "2026-12-01", status: "present" }, { day: "2026-12-02", status: "absent" }, { day: "2026-12-03", status: "late" },
      { day: "2026-12-09", status: "absent" }, { day: "2026-11-01", status: "absent" },
    ];
    expect(attendanceSummary(marks, "2026-11-16", "2026-12-15")).toEqual({ marked: 4, present: 1, absent: 2, late: 1, lastAbsent: "2026-12-09" });
  });
});

describe("termLines", () => {
  it("keeps the student's own line per term, in term order, skipping terms without marks", () => {
    const ranks: Record<string, { average: number; rank: number; classSize: number }>[] = [
      { e1: { average: 72.456, rank: 5, classSize: 30 }, e2: { average: 80, rank: 1, classSize: 30 } },
      {},
      { e1: { average: 68, rank: 9, classSize: 29 } },
    ];
    expect(termLines(ranks, "e1")).toEqual([
      { term: 1, average: 72.5, rank: 5, size: 30 },
      { term: 3, average: 68, rank: 9, size: 29 },
    ]);
    expect(termLines(ranks, "zz")).toEqual([]);
  });
});
