import { describe, expect, it } from "vitest";
import { marksProgress } from "./marks-progress";

const classes = [{ id: "5a", grade: "5", section: "A" }, { id: "6a", grade: "6", section: "A" }, { id: "7a", grade: "7", section: "A" }];
const subjects = [{ id: "m5", name: "Maths", grade: "5" }, { id: "sport", name: "Sport", grade: null }, { id: "m6", name: "Maths", grade: "6" }];
const enrolled = [{ enrollmentId: "a", classId: "5a" }, { enrollmentId: "b", classId: "5a" }, { enrollmentId: "c", classId: "6a" }];

describe("marksProgress", () => {
  it("counts per class and subject, the least finished class first", () => {
    const marked = [["a", "m5"], ["b", "m5"], ["a", "sport"], ["left", "m5"]].map(([enrollmentId, subjectId]) => ({ enrollmentId, subjectId }));
    expect(marksProgress(classes, subjects, enrolled, marked)).toEqual([
      { ...classes[1], students: 1, subjects: 2, done: 0, percent: 0, open: [{ id: "sport", name: "Sport", entered: 0 }, { id: "m6", name: "Maths", entered: 0 }] },
      { ...classes[0], students: 2, subjects: 2, done: 1, percent: 75, open: [{ id: "sport", name: "Sport", entered: 1 }] },
    ]);
  });

  it("a finished class has nothing open, and a mark read twice counts once", () => {
    const marked = ["m6", "m6", "sport"].map((subjectId) => ({ enrollmentId: "c", subjectId }));
    expect(marksProgress(classes, subjects, enrolled, marked).find((c) => c.id === "6a")).toMatchObject({ done: 2, percent: 100, open: [] });
  });
});
