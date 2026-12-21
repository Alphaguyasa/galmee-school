import { describe, expect, it } from "vitest";
import { classResults } from "./class-results";

const subjects = [
  { id: "math", name: "Mathematics", maxMark: 100 },
  { id: "eng", name: "English", maxMark: 50 },
  { id: "art", name: "Art", maxMark: 20 },
];

describe("classResults", () => {
  it("per subject: entered, average out of 100, highest, lowest, under half; weakest first", () => {
    const marks = {
      a: { math: 80, eng: 20 },
      b: { math: 40, eng: 30 },
      c: { math: 60 },
    };
    const r = classResults(subjects, marks, ["a", "b", "c"]);
    expect(r.subjects.map((s) => s.subjectId)).toEqual(["eng", "math", "art"]);
    expect(r.subjects[0]).toEqual({ subjectId: "eng", name: "English", maxMark: 50, entered: 2, averagePct: 50, highest: 30, lowest: 20, underHalf: 1 });
    expect(r.subjects[1]).toMatchObject({ entered: 3, averagePct: 60, highest: 80, lowest: 40, underHalf: 1 });
    expect(r.subjects[2]).toMatchObject({ entered: 0, averagePct: null, highest: null, lowest: null, underHalf: 0 });
    expect(r.students).toBe(3);
    expect(r.complete).toBe(0);
    expect(r.overallPct).toBe(55);
  });

  it("counts complete students and ignores marks of students not in the class", () => {
    const marks = { a: { math: 100, eng: 50, art: 20 }, z: { math: 0 } };
    const r = classResults(subjects, marks, ["a", "b"]);
    expect(r.complete).toBe(1);
    expect(r.subjects.find((s) => s.subjectId === "math")).toMatchObject({ entered: 1, lowest: 100 });
    expect(r.overallPct).toBe(100);
  });

  it("nothing entered yet", () => {
    const r = classResults(subjects, {}, ["a"]);
    expect(r.overallPct).toBeNull();
    expect(r.subjects.every((s) => s.averagePct === null)).toBe(true);
    expect(classResults([], {}, ["a"]).complete).toBe(0);
  });
});
