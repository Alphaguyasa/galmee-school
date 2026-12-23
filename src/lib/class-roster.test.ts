import { describe, expect, it } from "vitest";
import { classRoster, rosterSheet, termsWithMarks, yearCards, type RosterMark } from "./class-roster";

const student = (id: string, rollNo: number) => ({ enrollmentId: id, rollNo, fullName: `Student ${id}`, studentNo: null });
const students = [student("a", 1), student("b", 2), student("c", 3), student("d", 4)];
const subjects = [
  { id: "m", name: "Maths", maxMark: 100 },
  { id: "e", name: "English", maxMark: 50 },
];
const mark = (enrollmentId: string, subjectId: string, term: number, value: number): RosterMark => ({ enrollmentId, subjectId, term, mark: value });
const marks = [
  mark("a", "m", 1, 80), mark("a", "e", 1, 40), mark("a", "m", 2, 71), mark("a", "e", 2, 41),
  mark("b", "m", 1, 90), mark("b", "e", 1, 30), mark("b", "m", 2, 60.5),
  mark("c", "m", 1, 50),
  mark("gone", "m", 3, 99),
];

describe("classRoster", () => {
  it("ranks one term like the report card, equal totals share a rank", () => {
    const { rows, averages, ranked } = classRoster(students, subjects, marks, [1]);
    expect(rows.map((r) => [r.total, r.average, r.rank, r.missing])).toEqual([[120, 60, 1, 0], [120, 60, 1, 0], [50, 50, 3, 1], [null, null, null, 2]]);
    expect(averages).toEqual([73.33, 35]);
    expect(ranked).toBe(3);
  });

  it("averages each subject over the terms of the year and counts what is missing", () => {
    const { rows } = classRoster(students, subjects, marks, [1, 2]);
    expect(rows[0]).toMatchObject({ marks: [75.5, 40.5], total: 116, average: 58, rank: 1, missing: 0 });
    expect(rows[1]).toMatchObject({ marks: [75.25, 30], total: 105.25, average: 52.63, rank: 2, missing: 1 });
    expect(rows[2]).toMatchObject({ marks: [50, null], missing: 3, rank: 3 });
  });

  it("puts the terms of a student side by side with the year", () => {
    const { cards, ranked } = yearCards(students, subjects, marks, [1, 2]);
    expect(ranked).toBe(3);
    expect(cards[0].subjects).toEqual([{ marks: [80, 71], average: 75.5 }, { marks: [40, 41], average: 40.5 }]);
    expect(cards[0].terms.map((t) => [t.total, t.rank])).toEqual([[120, 1], [112, 1]]);
    expect(cards[1]).toMatchObject({ missing: 1, year: { total: 105.25, rank: 2 }, subjects: [{ average: 75.25 }, { marks: [30, null], average: 30 }] });
    expect(cards[3].year).toEqual({ total: null, average: null, rank: null });
  });

  it("knows the terms with marks", () => expect(termsWithMarks(marks)).toEqual([1, 2, 3]));

  it("writes the sheet with numbers and empty cells", () => {
    const words = { roll: "No.", name: "Name", studentNo: "ID", total: "Total", average: "Average", rank: "Rank", missing: "Missing", classAverage: "Class average" };
    const sheet = rosterSheet("5 A", subjects, classRoster(students, subjects, marks, [1]), words);
    expect(sheet[0]).toEqual(["No.", "Name", "ID", "Maths (100)", "English (50)", "Total", "Average", "Rank", "Missing"]);
    expect(sheet[3]).toEqual([3, "Student c", null, 50, null, 50, 50, 3, 1]);
    expect(sheet[5]).toEqual([null, "Class average", null, 73.33, 35]);
    expect(sheet.at(-1)).toEqual(["5 A"]);
  });
});
