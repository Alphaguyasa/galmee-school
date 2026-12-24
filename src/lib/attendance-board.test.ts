import { describe, expect, it } from "vitest";
import { attendanceBoard, holidayOn, isSchoolDay, pastCheckTime } from "./attendance-board";

const classes = [
  { id: "a", grade: "Grade 1", section: "A" },
  { id: "b", grade: "Grade 1", section: "B" },
  { id: "c", grade: "Grade 2", section: "A" },
  { id: "empty", grade: "Grade 3", section: "A" },
];
const enrolled = [
  { enrollmentId: "a1", classId: "a" },
  { enrollmentId: "a2", classId: "a" },
  { enrollmentId: "b1", classId: "b" },
  { enrollmentId: "b2", classId: "b" },
  { enrollmentId: "c1", classId: "c" },
];

describe("attendanceBoard", () => {
  it("marks classes done, partly done or still open, and leaves out empty classes", () => {
    const rows = attendanceBoard(classes, enrolled, ["a1", "a2", "b1", "x9"]);
    expect(rows.map((r) => [r.id, r.state, r.marked, r.size])).toEqual([
      ["a", "done", 2, 2],
      ["b", "partial", 1, 2],
      ["c", "open", 0, 1],
    ]);
  });
});

describe("isSchoolDay", () => {
  it("is Monday to Friday", () => {
    expect(isSchoolDay("2026-12-07")).toBe(true); // Monday
    expect(isSchoolDay("2026-12-11")).toBe(true); // Friday
    expect(isSchoolDay("2026-12-12")).toBe(false); // Saturday
    expect(isSchoolDay("2026-12-06")).toBe(false); // Sunday
  });
  it("is not a public holiday", () => {
    expect(holidayOn("2027-01-07")).toBe("genna");
    expect(isSchoolDay("2027-01-07")).toBe(false);
    expect(isSchoolDay("2027-01-08")).toBe(true);
    // The start of the long fast is in the calendar, but schools are open.
    expect(holidayOn("2027-03-08")).toBeNull();
  });
});

describe("pastCheckTime", () => {
  it("turns at 10:00 Addis Ababa time (07:00 UTC)", () => {
    expect(pastCheckTime(new Date("2026-12-07T06:59:00Z"))).toBe(false);
    expect(pastCheckTime(new Date("2026-12-07T07:00:00Z"))).toBe(true);
    expect(pastCheckTime(new Date("2026-12-07T20:59:00Z"))).toBe(true);
  });
});
