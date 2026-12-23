import { describe, expect, it } from "vitest";
import { ATTENDANCE_LOCKED, attendanceArgs, changedEntries, lockedResult, marksArgs, readMarks, waitingAttendance, waitingMarks } from "./class-offline";

const attendance = (day: string, marks: Record<string, string>, over = {}) => ({ rpc: "sc_save_attendance", state: "pending" as const, args: attendanceArgs(day, marks), ...over });
const marks = (subject: string, term: number, m: Record<string, string>) => ({ rpc: "sc_save_marks", state: "pending" as const, args: marksArgs(subject, term, m) });

describe("lockedResult", () => {
  it("passes a full save and an error through", () => {
    const ok = { data: { saved: 20, locked: 0 }, error: null, status: 200 };
    const bad = { data: null, error: { message: "bad_day" }, status: 400 };
    expect(lockedResult(ok, ATTENDANCE_LOCKED)).toBe(ok);
    expect(lockedResult(bad, ATTENDANCE_LOCKED)).toBe(bad);
  });
  it("turns entries the database left alone into a refusal the teacher sees", () => {
    expect(lockedResult({ data: { saved: 3, locked: 2 }, error: null, status: 200 }, ATTENDANCE_LOCKED)).toMatchObject({ error: { message: ATTENDANCE_LOCKED }, status: 409 });
  });
});

describe("what still waits on the phone", () => {
  it("is shown for this day and class, the newest entry winning", () => {
    const entries = [attendance("2026-12-22", { a: "absent", b: "present" }), attendance("2026-12-22", { a: "late", z: "absent" }), attendance("2026-12-21", { b: "absent" })];
    expect(waitingAttendance(entries, "2026-12-22", ["a", "b"])).toEqual({ a: "late", b: "present" });
  });
  it("is shown for this subject and term", () => {
    const entries = [marks("s1", 1, { a: "78.5" }), marks("s2", 1, { a: "10" }), marks("s1", 2, { a: "20" })];
    expect(waitingMarks(entries, "s1", 1, ["a", "b"])).toEqual({ a: "78.5" });
  });
  it("leaves out fee payments and refused entries", () => {
    const entries = [attendance("2026-12-22", { a: "absent" }, { state: "dead" }), { rpc: "sc_record_fee_payment", state: "pending" as const, args: { p_amount: 5 } }];
    expect(waitingAttendance(entries, "2026-12-22", ["a"])).toEqual({});
  });
});

describe("changedEntries", () => {
  it("keeps new and different entries only", () => {
    expect(changedEntries({ a: "present", b: "absent", c: "late" }, { a: "present", b: "present" })).toEqual({ b: "absent", c: "late" });
  });
});

describe("readMarks", () => {
  it("skips empty boxes and evens out how a number is written", () => {
    expect(readMarks({ a: " 78.50 ", b: "", c: "0" }, 100)).toEqual({ a: "78.5", c: "0" });
  });
  it("refuses a mark above the maximum or that is no number", () => {
    expect([readMarks({ a: "101" }, 100), readMarks({ a: "7,55,1" }, 100), readMarks({ a: "-1" }, 100), readMarks({ a: "1.234" }, 100)]).toEqual([null, null, null, null]);
  });
  it("reads a comma as the point of a mark", () => expect(readMarks({ a: "7,5" }, 100)).toEqual({ a: "7.5" }));
});
