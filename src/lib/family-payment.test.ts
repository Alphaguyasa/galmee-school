import { describe, expect, it } from "vitest";
import { inPayOrder, layOut, owedInAll, readAmount, receiptIds, type OpenBill } from "./family-payment";

const bill = (invoiceId: string, remaining: number, dueDate: string | null, periodKey = "2019-04", fullName = "Bontu"): OpenBill => ({
  invoiceId, remaining, dueDate, periodKey, fullName, studentId: "s", classLabel: "5 A", description: "Fee",
});

describe("one sum for several bills", () => {
  it("pays the oldest first and the last one in part", () => {
    const bills = inPayOrder([bill("c", 500, "2026-12-10"), bill("a", 1000.5, "2026-10-10"), bill("b", 700, "2026-11-10")]);
    expect(bills.map((b) => b.invoiceId)).toEqual(["a", "b", "c"]);
    expect(layOut(1200, bills)).toEqual({ shares: [{ invoiceId: "a", amount: 1000.5 }, { invoiceId: "b", amount: 199.5 }], left: 0 });
  });
  it("two children with the same day go by name; a bill without a day comes last", () => {
    expect(inPayOrder([bill("x", 1, null), bill("y", 1, "2026-11-10", "2019-03", "Tola"), bill("z", 1, "2026-11-10", "2019-03", "Abdi")]).map((b) => b.invoiceId)).toEqual(["z", "y", "x"]);
  });
  it("money above what is owed is told, not taken", () => {
    const bills = [bill("a", 100.1, null), bill("b", 0, null), bill("c", 200.2, null)];
    expect(owedInAll(bills)).toBe(300.3);
    expect(layOut(300.35, bills)).toEqual({ shares: [{ invoiceId: "a", amount: 100.1 }, { invoiceId: "c", amount: 200.2 }], left: 0.05 });
  });
  it("the shares always add up to the money given", () => {
    const bills = [bill("a", 33.33, null), bill("b", 33.33, null), bill("c", 33.34, null)];
    for (const amount of [0.01, 33.33, 66.67, 99.99, 100]) expect(owedInAll(layOut(amount, bills).shares.map((s) => ({ remaining: s.amount })))).toBe(amount);
  });
});

it("reads an amount as people type it", () => {
  expect(["1,500", " 20.5 ", "0", "-5", "1.005", "abc", ""].map(readAmount)).toEqual([1500, 20.5, null, null, null, null, null]);
});

it("takes only receipt ids from the address, each once", () => {
  const id = "00000000-0000-4000-8000-000000000801";
  expect(receiptIds(`${id},${id},x,../a`)).toEqual([id]);
  expect(receiptIds(undefined)).toEqual([]);
});
