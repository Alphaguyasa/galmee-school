import { describe, expect, it } from "vitest";
import { monthSheet, monthSheetRows, sheetDays, sheetHolidays } from "./month-sheet";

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

describe("holidays on the sheet", () => {
  // 7 January 2027 is Genna, a Thursday.
  it("marks a public holiday without attendance, and lists it", () => {
    const sheet = monthSheet(students, [], "2027-01-06", "2027-01-08");
    expect(sheet.days.map((d) => d.holiday ?? null)).toEqual([null, "genna", null]);
    expect(sheetHolidays(sheet, (c) => c.toUpperCase())).toBe("29 GENNA");
    expect(monthSheetRows(sheet, { present: "P", absent: "A", late: "L", excused: "E" }, { roll: "", name: "", there: "", share: "", present: "", absent: "", late: "", excused: "" }, "Grey: 29 Genna").at(-1)).toEqual([null, "Grey: 29 Genna"]);
  });
  it("is a normal day when the school took attendance", () => {
    const sheet = monthSheet(students, [{ enrollmentId: "a", day: "2027-01-07", status: "present" }], "2027-01-06", "2027-01-08");
    expect(sheet.days.some((d) => d.holiday)).toBe(false);
    expect(sheetHolidays(sheet, String)).toBeNull();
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

describe("the register as an Excel sheet", () => {
  it("has the days as columns, a letter per mark, and the totals", () => {
    const sheet = monthSheet(
      [{ enrollmentId: "a", rollNo: 1, fullName: "Bontu" }, { enrollmentId: "b", rollNo: null, fullName: "Abdi" }],
      [{ enrollmentId: "a", day: "2026-12-21", status: "present" }, { enrollmentId: "a", day: "2026-12-22", status: "absent" }, { enrollmentId: "a", day: "2026-12-23", status: "late" }],
      "2026-12-21",
      "2026-12-23",
    );
    const words = { roll: "No", name: "Name", there: "There", share: "%", present: "Present", absent: "Absent", late: "Late", excused: "Excused" };
    expect(monthSheetRows(sheet, { present: "P", absent: "A", late: "L", excused: "E" }, words)).toEqual([
      ["No", "Name", 12, 13, 14, "There", "Absent", "Late", "Excused", "%"],
      [1, "Bontu", "P", "A", "L", 2, 1, 1, 0, 66.7],
      [null, "Abdi", null, null, null, 0, 0, 0, 0, null],
    ]);
  });
});
