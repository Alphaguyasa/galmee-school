import { describe, expect, it } from "vitest";
import { dueDays } from "./fee-due";
import { feeForecast } from "./fee-forecast";

// Tahsas 1, 2019 is 10 December 2026.
describe("dueDays", () => {
  it("offers the 10th of the month while it is still to come", () => {
    const d = dueDays("2019-04", "2026-12-12");
    expect(d.usual).toBe("2026-12-19");
    expect(d.days[0]).toBe("2026-12-12");
    expect(d.days).toContain(d.usual);
  });
  it("gives a week when bills are made late, never a day that is over", () => {
    const d = dueDays("2019-04", "2026-12-28");
    expect(d.usual).toBe("2027-01-04");
    expect(d.days[0]).toBe("2026-12-28");
    expect(d.days).toContain(d.usual);
    expect(dueDays("2019", "2026-12-28").usual).toBe("2027-01-04");
  });
  it("starts at the period when it is billed ahead", () => {
    const d = dueDays("2019-T3", "2026-12-28");
    expect(d.days[0]).toBe("2027-03-10");
    expect(d.usual).toBe("2027-03-19");
  });
});

describe("the forecast", () => {
  const bill = (dueDate: string | null) => [{ id: "i", family: "f", familyName: "F", phone: null, student: "s", amount: 100, paid: 100, dueDate }];
  const paid = [{ invoiceId: "i", amount: 100, day: "2026-12-19" }];
  it("never starts from bills without a last day to pay", () => {
    expect(feeForecast(bill(null), paid, "2027-01-20")).toBeNull();
    expect(feeForecast(bill(dueDays("2019-04", "2026-12-12").usual), paid, "2027-01-20")).not.toBeNull();
  });
});
