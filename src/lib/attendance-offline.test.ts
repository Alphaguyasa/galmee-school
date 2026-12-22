import { describe, expect, it } from "vitest";
import { ATTENDANCE_LOCKED, attendanceArgs, attendanceResult, waitingMarks } from "./attendance-offline";

const entry = (day: string, marks: Record<string, string>, over = {}) => ({ rpc: "sc_save_attendance", state: "pending" as const, args: attendanceArgs(day, marks), ...over });

describe("attendanceResult", () => {
  it("passes a full save and an error through", () => {
    const ok = { data: { saved: 20, locked: 0 }, error: null, status: 200 };
    const bad = { data: null, error: { message: "bad_day" }, status: 400 };
    expect(attendanceResult(ok)).toBe(ok);
    expect(attendanceResult(bad)).toBe(bad);
  });
  it("turns marks the database left alone into a refusal the teacher sees", () => {
    expect(attendanceResult({ data: { saved: 3, locked: 2 }, error: null, status: 200 })).toMatchObject({ error: { message: ATTENDANCE_LOCKED }, status: 409 });
  });
});

describe("waitingMarks", () => {
  it("shows what waits for this day and class, the newest first", () => {
    const entries = [entry("2026-12-22", { a: "absent", b: "present" }), entry("2026-12-22", { a: "late", z: "absent" }), entry("2026-12-21", { b: "absent" })];
    expect(waitingMarks(entries, "2026-12-22", ["a", "b"])).toEqual({ a: "late", b: "present" });
  });
  it("ignores fee payments and refused entries", () => {
    const entries = [entry("2026-12-22", { a: "absent" }, { state: "dead" }), { rpc: "sc_record_fee_payment", state: "pending" as const, args: { p_amount: 5 } }];
    expect(waitingMarks(entries, "2026-12-22", ["a"])).toEqual({});
  });
});
