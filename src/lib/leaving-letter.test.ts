import { describe, expect, it } from "vitest";
import { letterYears } from "./leaving-letter";

describe("letterYears", () => {
  const years = [{ enrollmentId: "a", year: 2018, classLabel: "4 A" }, { enrollmentId: "b", year: 2019, classLabel: "5 A" }];
  it("lists the newest year first with the average of its own terms", () => {
    const terms = [{ enrollmentId: "a", term: 1, average: 70 }, { enrollmentId: "a", term: 2, average: 75.5 }, { enrollmentId: "b", term: 1, average: 81.04 }];
    expect(letterYears(years, terms)).toEqual([
      { year: 2019, classLabel: "5 A", average: 81, terms: 1 },
      { year: 2018, classLabel: "4 A", average: 72.8, terms: 2 },
    ]);
  });
  it("gives no average for a year without marks", () => {
    expect(letterYears(years, []).map((y) => y.average)).toEqual([null, null]);
  });
});
