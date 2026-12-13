import { describe, expect, it } from "vitest";
import { canManageDiscounts, discountErrorKey, needsNote, parseRuleInput, parseSiblingRefresh, toInvoiceDiscount } from "./discounts";

describe("parseRuleInput", () => {
  it("reads a percentage or an amount as people write them", () => {
    expect(parseRuleInput({ name: " Sibling ", kind: "sibling", type: "pct", value: "20%" })).toEqual({
      ok: true,
      rule: { name: "Sibling", kind: "sibling", pct: 20, amount: null, priority: 100 },
    });
    expect(parseRuleInput({ name: "Kebele scholarship", kind: "scholarship", type: "amount", value: "1,500", priority: "200" })).toEqual({
      ok: true,
      rule: { name: "Kebele scholarship", kind: "scholarship", pct: null, amount: 1500, priority: 200 },
    });
  });
  it("refuses what the database would refuse", () => {
    expect(parseRuleInput({ name: "X", kind: "custom", type: "pct", value: "10" })).toEqual({ ok: false, error: "errorName" });
    expect(parseRuleInput({ name: "Promo", kind: "promo", type: "pct", value: "10" })).toEqual({ ok: false, error: "errorKind" });
    expect(parseRuleInput({ name: "Promo", kind: "custom", type: "pct", value: "150" })).toEqual({ ok: false, error: "errorValue" });
    expect(parseRuleInput({ name: "Promo", kind: "custom", type: "pct", value: "0" })).toEqual({ ok: false, error: "errorValue" });
    expect(parseRuleInput({ name: "Promo", kind: "custom", type: "pct", value: "1.234" })).toEqual({ ok: false, error: "errorValue" });
    expect(parseRuleInput({ name: "Promo", kind: "custom", type: "both", value: "10" })).toEqual({ ok: false, error: "errorValue" });
    expect(parseRuleInput({ name: "Promo", kind: "custom", type: "pct", value: "10", priority: "1001" })).toEqual({ ok: false, error: "errorPriority" });
  });
});

describe("helpers", () => {
  it("roles, notes, errors", () => {
    expect(canManageDiscounts("owner")).toBe(true);
    expect(canManageDiscounts("manager")).toBe(true);
    expect(canManageDiscounts("staff")).toBe(false);
    expect(needsNote("scholarship")).toBe(true);
    expect(needsNote("sponsor")).toBe(true);
    expect(needsNote("sibling")).toBe(false);
    expect(discountErrorKey("forbidden")).toBe("errorRole");
    expect(discountErrorKey("bad_value")).toBe("errorValue");
    expect(discountErrorKey("something else")).toBe("errorSave");
    expect(discountErrorKey("note_required")).toBe("errorNote");
    expect(discountErrorKey("already_assigned")).toBe("errorAlready");
  });
  it("reads the sibling refresh answer", () => {
    expect(parseSiblingRefresh({ added: 2, removed: 0, excluded: 1, rule: true })).toEqual({ added: 2, removed: 0, excluded: 1, rule: true });
    expect(parseSiblingRefresh({ added: -1, removed: 0, excluded: 0, rule: true })).toBeNull();
    expect(parseSiblingRefresh(null)).toBeNull();
  });
});

describe("toInvoiceDiscount", () => {
  it("shows a discount only when something was taken off", () => {
    expect(toInvoiceDiscount({ discount_amount: "200.00", discount_rule_name: "Sibling" })).toEqual({ name: "Sibling", amount: 200 });
    expect(toInvoiceDiscount({ discount_amount: 0, discount_rule_name: null })).toBeNull();
    expect(toInvoiceDiscount({ discount_amount: null, discount_rule_name: null })).toBeNull();
    expect(toInvoiceDiscount(null)).toBeNull();
  });
});
