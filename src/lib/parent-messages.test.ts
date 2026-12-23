import { describe, expect, it } from "vitest";
import { absentMessages, feeMessages, paidText, resultMessages, type Child, type OpenBill } from "./parent-messages";

const child = (id: string, guardianPhone: string | null, guardianName: string | null = "Almaz"): Child => ({ studentId: `student-${id}`, fullName: `Child ${id}`, classLabel: "5 A", guardianName, guardianPhone });
const bill = (id: string, phone: string | null, remaining: number, dueDate: string | null): OpenBill => ({ ...child(id, phone), remaining, dueDate });
const today = "2026-12-23";
const detail = (n: number, who: string) => `${n} · ${who}`;

describe("messages to parents", () => {
  it("one message for a parent with two absent children, however the phone is written", () => {
    const m = absentMessages("Selam School", "en", today, [child("a", "0911 300 001"), child("b", "+251911300001"), child("c", null, null)]);
    expect(m).toHaveLength(2);
    expect(m[0].text).toBe("Selam School: Child a (5 A), Child b (5 A) are not at school today, Tahsas 14, 2019. Please let us know why. Thank you.");
    expect([m[1].name, m[1].phone]).toEqual(["Child c (5 A)", null]);
  });
  it("a child marked absent later is another message; the same list is not", () => {
    const key = (...ids: string[]) => absentMessages("S", "am", today, ids.map((i) => child(i, "0911300001")))[0].key;
    expect(key("a", "b")).toBe(key("b", "a"));
    expect(key("a")).not.toBe(key("a", "b"));
  });
  it("adds up a family's bills, says the first day to pay and puts the late ones first", () => {
    const m = feeMessages("Selam School", "en", today, [bill("a", "0911300001", 1500, "2027-01-05"), bill("b", "0911300002", 700.25, "2026-12-01"), bill("b", "0911300002", 700.25, "2027-01-01"), bill("c", "0911300002", 100, null), bill("d", "0911300004", 0, "2026-01-01")], detail);
    expect(m.map((x) => [x.late, x.total])).toEqual([[true, 1500.5], [false, 1500]]);
    expect(m[0].text).toBe("Selam School: school fees still to pay 1,500.50 birr. Child b (5 A) 1,400.50, Child c (5 A) 100.00. They were due on Hidar 22, 2019. If you have paid, sorry; please show us the receipt. Thank you.");
    expect(m[1].text).toContain("Child a (5 A). Pay by Tahsas 27, 2019.");
  });
  it("says average and rank of each child, and a corrected mark is another message", () => {
    const results = (average: number) => [{ ...child("a", "0911300001"), average, rank: 2, classSize: 41 }, { ...child("b", "0911300001"), average: 60, rank: 30, classSize: 41 }];
    const [m] = resultMessages("Selam School", "en", 2019, 1, results(78.25));
    expect(m.text).toBe("Selam School: results of term 1. Child a (5 A): average 78.25, rank 2 of 41. Child b (5 A): average 60, rank 30 of 41. Please collect the report card at the school. Thank you.");
    expect(resultMessages("S", "am", 2019, 1, results(79))[0].key).not.toBe(m.key);
    expect(resultMessages("S", "am", 2019, 1, results(78.25))[0].key).toBe(m.key);
    for (const lang of ["am", "om"] as const) expect(resultMessages("Selam", lang, 2019, 1, results(78.25))[0].text).toContain("78.25");
  });
  it("writes a receipt as text, for one bill or a whole family", () => {
    const a = { receiptNo: 1001, fullName: "Child a", classLabel: "5 A", what: "Monthly fee, Tahsas 2019", amount: 500 };
    expect(paidText("Selam School", "en", today, [a], 1000)).toBe("Selam School: we received 500.00 birr on Tahsas 14, 2019. Child a (5 A): Monthly fee, Tahsas 2019. Receipt No. 1001. Still to pay on this bill: 1,000.00 birr. Thank you.");
    expect(paidText("Selam School", "en", today, [a, { ...a, receiptNo: 1002, fullName: "Child b", amount: 700.5 }])).toContain("1,200.50 birr on Tahsas 14, 2019. Child a (5 A): Monthly fee, Tahsas 2019 500.00; Child b (5 A): Monthly fee, Tahsas 2019 700.50. Receipt No. 1001, 1002. Thank you.");
    for (const lang of ["am", "om"] as const) expect(paidText("Selam", lang, today, [a], 5)).toContain("1001");
  });
  it("has its words in every language", () => {
    for (const lang of ["am", "om", "en"] as const) {
      expect(absentMessages("Selam", lang, today, [child("a", "0911300001")])[0].text).toContain("Child a (5 A)");
      expect(feeMessages("Selam", lang, today, [bill("a", "0911300001", 5, today)], detail)[0].text).toContain("5.00");
    }
  });
});
