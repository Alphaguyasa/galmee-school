import { describe, expect, it } from "vitest";
import { monthSheet, sheetDays } from "./month-sheet";

const students = [{ enrollmentId: "a", rollNo: 1, fullName: "Abebe" }, { enrollmentId: "b", rollNo: 2, fullName: "Bontu" }];

describe("sheetDays", () => {
  it("leaves out weekends and names days in the Ethiopian calendar", () => {
    // 10 December 2026 is a Thursday and Tahsas 1, 2019.
    expect(sheetDays("2026-12-10", "2026-12-15", new Set()).map((d) => d.day)).toEqual([1, 2, 5, 6]);
  });
  it("keeps a Saturday on which attendance was taken", () => {
    expect(sheetDays("2026-12-10", "2026-12-15", new Set(["2026-12-12"])).map((d) => d.day)).toEqual([1, 2, 3, 5, 6]);
  });
});

describe("monthSheet", () => {
  const marks = [
    { enrollmentId: "a", day: "2026-12-10", status: "present" },
    { enrollmentId: "a", day: "2026-12-11", status: "late" },
    { enrollmentId: "b", day: "2026-12-10", status: "absent" },
    { enrollmentId: "b", day: "2026-12-11", status: "excused" },
    { enrollmentId: "b", day: "2026-12-09", status: "present" },
    { enrollmentId: "gone", day: "2026-12-12", status: "present" },
  ];
  const sheet = monthSheet(students, marks, "2026-12-10", "2026-12-14");
  it("puts each mark under its day and leaves days without one empty", () => {
    expect(sheet.days.map((d) => d.iso)).toEqual(["2026-12-10", "2026-12-11", "2026-12-14"]);
    expect(sheet.rows.map((r) => r.marks)).toEqual([["present", "late", null], ["absent", "excused", null]]);
  });
  it("counts each student and the class, late as there", () => {
    expect(sheet.rows[0]).toMatchObject({ present: 1, late: 1, absent: 0, excused: 0 });
    expect([sheet.marked, sheet.there]).toEqual([4, 2]);
  });
});
