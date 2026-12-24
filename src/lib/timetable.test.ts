import { describe, expect, it } from "vitest";
import { addisClock, coverPlan, lessonsOfDay, teachersOf, busyIn, clashes, evenHours, localClock, periodsOf, weekdaysOf, type Slot } from "./timetable";

const slot = (classId: string, weekday: number, period: number, teacherName: string | null, teacherId: string | null = null): Slot => ({ classId, weekday, period, subjectId: "m", teacherId, teacherName });

describe("the timetable of the school", () => {
  it("finds a teacher in two classes at once, however the name was typed", () => {
    const all = [slot("5A", 0, 1, "Tola Gemechu", "u1"), slot("5B", 0, 1, " tola  gemechu "), slot("5C", 0, 2, "Tola Gemechu"), slot("5D", 0, 1, "Aster"), slot("5E", 0, 1, null)];
    expect(clashes(all)).toEqual([{ weekday: 0, period: 1, teacher: "Tola Gemechu", classIds: ["5A", "5B"] }]);
    expect(busyIn(all, 0, 2, "TOLA GEMECHU")).toEqual(["5C"]);
    expect(busyIn(all, 0, 1, " ")).toEqual([]);
  });
  it("shows the school week, and a Saturday only where it is used", () => {
    expect(weekdaysOf([])).toEqual([0, 1, 2, 3, 4]);
    expect(weekdaysOf([{ weekday: 5 }])).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("has as many lessons as are used", () => {
    expect([periodsOf([], []), periodsOf([{ period: 8 }], []), periodsOf([{ period: 2 }], [{ period: 6, starts: "", ends: "" }])]).toEqual([7, 8, 6]);
  });
  it("fills in the hours with one break", () => {
    expect(evenHours(3, "08:00", 40, 2, 20)).toEqual([
      { period: 1, starts: "08:00", ends: "08:40" },
      { period: 2, starts: "08:40", ends: "09:20" },
      { period: 3, starts: "09:40", ends: "10:20" },
    ]);
    expect(evenHours(12, "20:00", 60, 0, 0).at(-1)).toEqual({ period: 3, starts: "22:00", ends: "23:00" });
  });
  it("says the hour as people do", () => {
    expect(["08:00", "12:30", "18:05", "06:00"].map(localClock)).toEqual(["2:00", "6:30", "12:05", "12:00"]);
  });
});

describe("the lessons of a day", () => {
  const mine = (weekday: number, period: number, classId = "c1"): Slot => ({ classId, weekday, period, subjectId: "s", teacherId: "me", teacherName: null });
  const hours = [{ period: 1, starts: "08:00", ends: "08:40" }, { period: 2, starts: "08:40", ends: "09:20" }, { period: 4, starts: "10:20", ends: "11:00" }];
  const states = (clock: string) => lessonsOfDay([mine(0, 4), mine(0, 1), mine(1, 1), mine(0, 2), mine(0, 4, "c2")], hours, 0, clock).map((l) => `${l.period}${l.slot.classId}:${l.state}`);
  it("says what is on and what comes next, two classes at once included", () => {
    expect(states("07:00")).toEqual(["1c1:next", "2c1:later", "4c1:later", "4c2:later"]);
    expect(states("08:39")).toEqual(["1c1:now", "2c1:next", "4c1:later", "4c2:later"]);
    expect(states("08:40")).toEqual(["1c1:past", "2c1:now", "4c1:next", "4c2:next"]);
    expect(states("11:00")).toEqual(["1c1:past", "2c1:past", "4c1:past", "4c2:past"]);
  });
  it("calls nothing past or next without hours", () => {
    expect(lessonsOfDay([mine(0, 1)], [], 0, "12:00")[0]).toMatchObject({ state: "later", starts: null });
  });
  it("reads the clock of Addis Ababa", () => {
    expect(addisClock(new Date("2026-12-24T21:30:00Z"))).toEqual({ weekday: 4, clock: "00:30" });
    expect(addisClock(new Date("2026-12-21T05:05:00Z"))).toEqual({ weekday: 0, clock: "08:05" });
  });
});

describe("cover for a teacher who is away", () => {
  const s = (classId: string, period: number, teacherName: string | null, subjectId = "m", weekday = 0): Slot => ({ classId, weekday, period, subjectId, teacherId: null, teacherName });
  // Monday: Abel is away. Bona teaches maths too, Chala has nothing on Monday, Desta is busy all morning.
  const week = [s("5A", 1, "Abel"), s("5B", 2, "Abel"), s("5B", 1, "Desta", "e"), s("5A", 2, "desta ", "e"), s("6A", 2, "Bona"), s("6A", 3, "Bona"), s("6A", 1, "Chala", "e", 1), s("5A", 3, null)];
  it("lists every teacher once", () => {
    expect(teachersOf(week).map((x) => x.name)).toEqual(["Abel", "Bona", "Chala", "Desta"]);
  });
  it("proposes the one who teaches the subject, then the one with the fewest lessons", () => {
    const plan = coverPlan(week, 0, new Set(["abel"]));
    expect(plan.map((l) => [l.classId, l.period, l.choice])).toEqual([["5A", 1, "bona"], ["5B", 2, "chala"]]);
    expect(plan[1].free.map((x) => x.name)).toEqual(["Chala"]);
  });
  it("gives nobody two classes at once and says when nobody is free", () => {
    const plan = coverPlan([s("5A", 1, "Abel"), s("5B", 1, "Eden"), s("5C", 2, "Bona")], 0, new Set(["abel", "eden"]));
    expect(plan.map((l) => l.choice)).toEqual(["bona", null]);
  });
});
