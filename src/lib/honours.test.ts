import { describe, expect, it } from "vitest";
import { honours, missingMarks } from "./honours";

const register = ["Abel", "Bontu", "Chala", "Desta"].map((fullName) => ({ enrollmentId: fullName[0], fullName }));
const ranks = { A: { rank: 2, average: 88, classSize: 4 }, B: { rank: 1, average: 91.5, classSize: 4 }, C: { rank: 2, average: 88, classSize: 4 } };

describe("certificates of honour", () => {
  it("go to everybody up to the place, two on one place both", () => {
    expect(honours(register, ranks, 1).map((h) => h.fullName)).toEqual(["Bontu"]);
    expect(honours(register, ranks, 3).map((h) => `${h.rank} ${h.fullName}`)).toEqual(["1 Bontu", "2 Abel", "2 Chala"]);
  });
  it("wait for the last mark", () => {
    expect(missingMarks(["m", "e"], ["A", "B"], { A: { m: 80, e: 0 }, B: { m: 70 } })).toBe(1);
    expect(missingMarks(["m"], ["A"], { A: { m: 80 } })).toBe(0);
  });
});
