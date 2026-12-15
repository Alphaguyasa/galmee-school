import { describe, expect, it } from "vitest";
import { absencesToFollow, type AbsenceMark } from "./absences";

const marks = (id: string, days: [string, string][]): AbsenceMark[] => days.map(([day, status]) => ({ enrollmentId: id, day, status }));

describe("absencesToFollow", () => {
  const all = [
    ...marks("away", [["2026-12-10", "present"], ["2026-12-11", "absent"], ["2026-12-14", "absent"], ["2026-12-15", "absent"]]),
    ...marks("often", [["2026-12-02", "absent"], ["2026-12-04", "absent"], ["2026-12-08", "absent"], ["2026-12-15", "present"]]),
    ...marks("once", [["2026-12-11", "absent"], ["2026-12-15", "present"]]),
    ...marks("twoInRow", [["2026-12-14", "absent"], ["2026-12-15", "absent"]]),
    ...marks("never", [["2026-12-15", "late"]]),
  ];
  const rows = absencesToFollow(all);

  it("keeps students still away two days running or absent three times, still-away first", () => {
    expect(rows.map((r) => [r.enrollmentId, r.streak, r.absent])).toEqual([["away", 3, 3], ["twoInRow", 2, 2], ["often", 0, 3]]);
  });

  it("gives the last absence and how many days were marked", () => {
    expect(rows.find((r) => r.enrollmentId === "often")).toMatchObject({ lastAbsent: "2026-12-08", marked: 4 });
  });
});
