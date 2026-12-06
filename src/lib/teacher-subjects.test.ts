import { describe, expect, it } from "vitest";
import { allowedSubjectIds, teachersBySubject } from "./teacher-subjects";

const A = "a", B = "b";
const assignments = [
  { id: "1", userId: "t1", subjectId: A },
  { id: "2", userId: "t2", subjectId: B },
  { id: "3", userId: "t1", subjectId: B },
  { id: "4", userId: "gone", subjectId: A },
];

describe("allowedSubjectIds", () => {
  it("does not limit the owner or a manager", () => {
    expect(allowedSubjectIds("owner", "t1", assignments)).toBeNull();
    expect(allowedSubjectIds("manager", "t1", assignments)).toBeNull();
  });
  it("does not limit staff while the school has given nobody a subject", () => {
    expect(allowedSubjectIds("staff", "t1", [])).toBeNull();
  });
  it("limits staff to their own subjects once anyone has one", () => {
    expect([...allowedSubjectIds("staff", "t1", assignments)!].sort()).toEqual([A, B]);
    expect([...allowedSubjectIds("staff", "t2", assignments)!]).toEqual([B]);
    expect(allowedSubjectIds("staff", "t3", assignments)!.size).toBe(0);
  });
});

describe("teachersBySubject", () => {
  it("groups by subject, sorts by name and skips people no longer active", () => {
    const names = new Map([
      ["t1", "Tolosa"],
      ["t2", "Abebech"],
    ]);
    const m = teachersBySubject(assignments, names);
    expect(m.get(A)?.map((x) => x.fullName)).toEqual(["Tolosa"]);
    expect(m.get(B)?.map((x) => x.fullName)).toEqual(["Abebech", "Tolosa"]);
  });
});
