import { describe, expect, it } from "vitest";
import { feeForecast, weekAfterDue, weekStart, type ForecastInvoice, type ForecastReceipt } from "./fee-forecast";

// Sunday 2026-12-13: the week starts Monday 2026-12-07.
const TODAY = "2026-12-13";

function inv(id: string, family: string, amount: number, paid: number, dueDate: string | null, student = id): ForecastInvoice {
  return { id, family, familyName: `Family ${family}`, phone: `09000000${family}`, student, amount, paid, dueDate };
}
const rc = (invoiceId: string, amount: number, day: string): ForecastReceipt => ({ invoiceId, amount, day });

describe("week helpers", () => {
  it("weeks start on Monday; weeks after due are clamped", () => {
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
    expect(weekAfterDue("2026-10-01", "2026-10-01")).toBe(0);
    expect(weekAfterDue("2026-10-01", "2026-10-08")).toBe(1);
    expect(weekAfterDue("2026-10-01", "2026-09-30")).toBe(-1);
    expect(weekAfterDue("2026-10-01", "2027-10-01")).toBe(12);
    expect(weekAfterDue("2026-10-01", "2025-10-01")).toBe(-4);
  });
});

describe("feeForecast", () => {
  it("no forecast without one older fee period", () => {
    expect(feeForecast([inv("a", "1", 1000, 0, "2026-12-10")], [], TODAY)).toBeNull();
    expect(feeForecast([], [], TODAY)).toBeNull();
  });

  // Family 1 always pays on the due day. Family 2 pays half 3 weeks late, half 5 weeks late. Family 3 still owes.
  const older = [
    inv("o1", "1", 1000, 1000, "2026-09-11"), inv("o2", "1", 1000, 1000, "2026-10-11"), inv("o6", "1", 1000, 1000, "2026-11-11"),
    inv("o3", "2", 1000, 1000, "2026-09-11"), inv("o4", "2", 1000, 1000, "2026-10-11"),
    inv("o5", "3", 1000, 0, "2026-10-11"),
  ];
  const olderReceipts = [
    rc("o1", 1000, "2026-09-11"), rc("o2", 1000, "2026-10-11"), rc("o6", 1000, "2026-11-11"),
    rc("o3", 500, "2026-10-02"), rc("o3", 500, "2026-10-16"), rc("o4", 500, "2026-11-01"), rc("o4", 500, "2026-11-15"),
  ];

  it("tiers per family: on time, may need a reminder (late, part payments, still owing)", () => {
    const f = feeForecast(older, olderReceipts, TODAY)!;
    expect(f.tiers).toEqual({ on_time: 1, usual: 0, reminder: 2, new: 0 });
    expect(f.reminders.map((r) => [r.family, r.owed])).toEqual([["3", 1000]]);
    expect(f.basis).toBe(6);
  });

  it("projects a new invoice on its family's curve: on-time family pays in the due week", () => {
    // Family 1 (on time, curve from o1/o2/o6: 100% in week 0) gets 2,000 due Wednesday 2026-12-09.
    const f = feeForecast([...older, inv("n1", "1", 2000, 0, "2026-12-09")], olderReceipts, TODAY)!;
    expect(f.thisWeek).toEqual({ expected: 2000, paid: 0 });
    expect(f.nextWeeks.map((w) => w.expected)).toEqual([0, 0, 0, 0]);
  });

  it("a late family's new invoice is expected 3 and 5 weeks after its due date", () => {
    // "May need a reminder" curve (o3, o4, o5 = 3,000: 1,000 paid in week 3, 1,000 in week 5): 2,000 due Monday 2026-12-07.
    const f = feeForecast([...older, inv("n2", "2", 2000, 0, "2026-12-07")], olderReceipts, TODAY)!;
    expect(f.thisWeek.expected).toBe(0);
    // weeks starting 12-14 (week 1), 12-21 (2), 12-28 (3), 01-04 (4)
    expect(f.nextWeeks).toEqual([
      { weekStart: "2026-12-14", expected: 0 },
      { weekStart: "2026-12-21", expected: 0 },
      { weekStart: "2026-12-28", expected: 666.67 },
      { weekStart: "2027-01-04", expected: 0 },
    ]);
  });

  it("money paid this week counts as paid and is not expected again", () => {
    const f = feeForecast(
      [...older, inv("n1", "1", 2000, 2000, "2026-12-09")],
      [...olderReceipts, rc("n1", 2000, "2026-12-10")],
      TODAY,
    )!;
    expect(f.thisWeek).toEqual({ expected: 2000, paid: 2000 });
    expect(f.nextWeeks.every((w) => w.expected === 0)).toBe(true);
  });

  it("a family with only new invoices has no tier yet and uses the school's overall curve", () => {
    const f = feeForecast([...older, inv("n9", "9", 1000, 0, "2026-12-09")], olderReceipts, TODAY)!;
    expect(f.tiers.new).toBe(1);
    // whole school's curve: of 6,000 older, 3,000 paid in week 0 -> 50% expected in the due week
    expect(f.thisWeek.expected).toBe(500);
  });

  it("invoices without a due date are left out", () => {
    const f = feeForecast([...older, inv("x", "1", 5000, 0, null)], olderReceipts, TODAY)!;
    expect(f.thisWeek.expected).toBe(0);
  });
});
