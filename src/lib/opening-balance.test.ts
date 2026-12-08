import { describe, expect, it } from "vitest";
import { openingErrorKey, openingRows } from "./opening-balance";

const students = [
  { enrollmentId: "e1", rollNo: 1, fullName: "Abebe" },
  { enrollmentId: "e2", rollNo: 2, fullName: "Bontu" },
  { enrollmentId: "e3", rollNo: 3, fullName: "Chaltu" },
];

describe("openingRows", () => {
  it("marks entered students and adds up what was entered and what is still owed", () => {
    const r = openingRows(students, [
      { enrollmentId: "e1", amount: 1200.1, remaining: 1200.1 },
      { enrollmentId: "e3", amount: 0.2, remaining: 0.1 },
      { enrollmentId: "other", amount: 999, remaining: 999 },
    ]);
    expect(r.rows.map((x) => x.entered?.amount ?? null)).toEqual([1200.1, null, 0.2]);
    expect(r.enteredCount).toBe(2);
    expect(r.waitingCount).toBe(1);
    expect(r.totalEntered).toBe(1200.3);
    expect(r.stillOwed).toBe(1200.2);
  });

  it("is all waiting for a class with nothing entered", () => {
    expect(openingRows(students, [])).toMatchObject({ enteredCount: 0, waitingCount: 3, totalEntered: 0, stillOwed: 0 });
  });
});

describe("openingErrorKey", () => {
  it.each([
    ["forbidden", "errorRole"],
    ["bad_amount", "errorAmount"],
    ["bad_note", "errorNote"],
    ["enrollment_not_found", "errorNotFound"],
    ["duplicate: already_entered", "errorAlready"],
    ["timeout", "errorSave"],
    [undefined, "errorSave"],
  ] as const)("%s -> %s", (m, key) => expect(openingErrorKey(m)).toBe(key));
});
