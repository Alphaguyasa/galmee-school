import { describe, expect, it } from "vitest";
import { classResults } from "./class-results";
import { compareSections } from "./section-compare";

const subjects = [{ id: "m", name: "Maths", maxMark: 50 }, { id: "e", name: "English", maxMark: 100 }, { id: "a", name: "Art", maxMark: 100 }];
const section = (label: string, marks: Record<string, Record<string, number>>) => ({ classId: label, label, results: classResults(subjects, marks, Object.keys(marks)) });

describe("sections of one grade side by side", () => {
  it("puts the widest gap first and counts each subject out of 100", () => {
    const c = compareSections([section("5 A", { x: { m: 40, e: 70 }, y: { m: 30, e: 80 } }), section("5 B", { z: { m: 20, e: 72.5 } })]);
    expect(c.rows).toEqual([
      { subjectId: "m", name: "Maths", averages: [70, 40], gap: 30 },
      { subjectId: "e", name: "English", averages: [75, 72.5], gap: 2.5 },
      { subjectId: "a", name: "Art", averages: [null, null], gap: null },
    ]);
    expect([c.overall, c.overallGap]).toEqual([[72.5, 56.3], 16.2]);
  });
  it("a section without marks leaves nothing to compare", () => {
    const c = compareSections([section("5 A", { x: { m: 40 } }), section("5 B", { z: {} })]);
    expect(c.rows[0]).toEqual({ subjectId: "a", name: "Art", averages: [null, null], gap: null });
    expect(c.rows.find((r) => r.subjectId === "m")).toEqual({ subjectId: "m", name: "Maths", averages: [80, null], gap: null });
  });
});
