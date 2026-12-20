import { describe, expect, it } from "vitest";
import { classAttendance, schoolRate } from "./class-attendance";

const classOf = new Map([
  ["a1", "Grade 1 A"],
  ["a2", "Grade 1 A"],
  ["b1", "Grade 10 B"],
  ["c1", "Grade 2 A"],
]);

describe("classAttendance", () => {
  it("counts late as present, leaves excused out of the rate, and puts the lowest class first", () => {
    const rows = classAttendance(
      [
        { enrollmentId: "a1", day: "2026-12-14", status: "present" },
        { enrollmentId: "a2", day: "2026-12-14", status: "late" },
        { enrollmentId: "a1", day: "2026-12-15", status: "absent" },
        { enrollmentId: "a2", day: "2026-12-15", status: "excused" },
        { enrollmentId: "b1", day: "2026-12-14", status: "present" },
        { enrollmentId: "c1", day: "2026-12-14", status: "excused" },
        { enrollmentId: "zz", day: "2026-12-14", status: "absent" }, // left the school: ignored
      ],
      classOf,
    );
    expect(rows.map((r) => [r.classLabel, r.rate, r.daysMarked, r.students])).toEqual([
      ["Grade 1 A", 67, 2, 2],
      ["Grade 10 B", 100, 1, 1],
      ["Grade 2 A", null, 1, 1],
    ]);
    expect(rows[0]).toMatchObject({ present: 1, late: 1, absent: 1, excused: 1 });
    expect(schoolRate(rows)).toBe(75);
  });

  it("is empty with no marks", () => {
    expect(classAttendance([], classOf)).toEqual([]);
    expect(schoolRate([])).toBeNull();
  });
});
