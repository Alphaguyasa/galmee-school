import { expect, it } from "vitest";
import { feeSlips, type SlipBill } from "./fee-slips";

const bill = (studentId: string, rollNo: number, periodKey: string, remaining: number, dueDate: string | null = null): SlipBill => ({ studentId, rollNo, fullName: studentId, guardianName: null, periodKey, description: "Monthly fee", remaining, dueDate });

it("gives one slip per student who owes, oldest bill first, in roll order", () => {
  const slips = feeSlips([bill("b", 2, "2019-04", 350.1, "2026-12-20"), bill("a", 1, "2019-04", 0), bill("c", 3, "2019-02", 10), bill("b", 2, "2019-03", 100.2, "2026-11-20")]);
  expect(slips.map((s) => [s.fullName, s.total])).toEqual([["b", 450.3], ["c", 10]]);
  expect(slips[0].bills.map((x) => x.periodKey)).toEqual(["2019-03", "2019-04"]);
});
