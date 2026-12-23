import { describe, expect, it } from "vitest";
import { billErrorKey, cancelledBills, paidAbove, reasonsFor } from "./bill-change";

describe("cancelledBills", () => {
  it("goes by the newest change of each bill, whatever order they come in", () => {
    const rows = [
      { invoice_id: "a", change: "cancel", created_at: "2026-12-23T10:00:00Z" },
      { invoice_id: "a", change: "price", created_at: "2026-12-22T10:00:00Z" },
      { invoice_id: "b", change: "cancel", created_at: "2026-12-22T10:00:00Z" },
      { invoice_id: "b", change: "amount", created_at: "2026-12-23T10:00:00Z" },
    ];
    expect([...cancelledBills(rows)]).toEqual(["a"]);
    expect([...cancelledBills([...rows].reverse())]).toEqual(["a"]);
    expect(cancelledBills([]).size).toBe(0);
  });
});

describe("the form", () => {
  it("offers reasons that fit the change", () => {
    expect(reasonsFor("cancel")).toContain("left");
    expect(reasonsFor("price")).not.toContain("left");
    for (const c of ["price", "amount", "cancel"] as const) expect(reasonsFor(c).at(-1)).toBe("other");
  });
  it("warns about bills on which more was paid", () => {
    expect(paidAbove([{ paid: 0 }, { paid: 1000 }, { paid: 2000 }], 1000)).toBe(1);
    expect(paidAbove([{ paid: 5 }], 0)).toBe(0);
  });
  it("says what the database refused", () => {
    expect(billErrorKey("forbidden")).toBe("billErrorRole");
    expect(billErrorKey("bad_amount")).toBe("billErrorAmount");
    expect(billErrorKey("locked")).toBe("errorLocked");
    expect(billErrorKey("bill_not_found")).toBe("errorSave");
    expect(billErrorKey(null)).toBe("errorSave");
  });
});
