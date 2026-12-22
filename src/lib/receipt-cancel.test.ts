import { describe, expect, it } from "vitest";
import { cancelErrorKey, isMissing, paidUpTo } from "./receipt-cancel";

describe("paidUpTo", () => {
  const receipts = [
    { receiptId: "a", receiptNo: 1, amount: 600, createdAt: "2026-12-01T08:00:00Z" },
    { receiptId: "b", receiptNo: 4, amount: 400.1, createdAt: "2026-12-05T08:00:00Z" },
    { receiptId: "c", receiptNo: 9, amount: 599.9, createdAt: "2026-12-10T08:00:00Z" },
  ];
  it("adds the receipts given so far", () => {
    expect(paidUpTo(receipts, new Map(), receipts[1])).toBe(1000.1);
  });
  it("leaves out one that was cancelled before, but not one cancelled later", () => {
    const cancelled = new Map([["a", "2026-12-08T08:00:00Z"]]);
    expect(paidUpTo(receipts, cancelled, receipts[1])).toBe(1000.1);
    expect(paidUpTo(receipts, cancelled, receipts[2])).toBe(1000);
  });
});

describe("cancelErrorKey", () => {
  it("knows the database's refusals", () => {
    expect(["forbidden", "reason_required", "locked", "receipt_not_found", undefined].map(cancelErrorKey)).toEqual(["cancelErrorRole", "cancelErrorReason", "errorLocked", "errorSave", "errorSave"]);
  });
});

describe("isMissing", () => {
  it("tells a database without the tables from a real failure", () => {
    expect([isMissing({ code: "PGRST205" }), isMissing({ code: "57014" }), isMissing(null)]).toEqual([true, false, false]);
  });
});
