import { holidaysBetween, type HolidayCode } from "@/lib/galmee/holidays";

/**
 * Morning attendance check for the director: which classes have not taken attendance today.
 * Absence messages go to parents before 9:30, so a class still open at 10:00 is flagged.
 */
export type BoardClass = { id: string; grade: string; section: string };
export type BoardRow = BoardClass & { size: number; marked: number; state: "done" | "partial" | "open" };

export const CHECK_HOUR = 10;
const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000;

/** Classes with students today, with how many are marked; classes without students are left out. */
export function attendanceBoard(
  classes: BoardClass[],
  enrolled: { enrollmentId: string; classId: string }[],
  marked: Iterable<string>,
): BoardRow[] {
  const markedSet = new Set(marked);
  const size = new Map<string, number>();
  const done = new Map<string, number>();
  for (const e of enrolled) {
    size.set(e.classId, (size.get(e.classId) ?? 0) + 1);
    if (markedSet.has(e.enrollmentId)) done.set(e.classId, (done.get(e.classId) ?? 0) + 1);
  }
  return classes
    .filter((c) => (size.get(c.id) ?? 0) > 0)
    .map((c) => {
      const n = size.get(c.id)!;
      const m = done.get(c.id) ?? 0;
      return { ...c, size: n, marked: m, state: m === 0 ? "open" : m < n ? "partial" : "done" };
    });
}

/** The public holiday a day is, or null. A Muslim holiday that waits for the moon counts on its expected day. */
export function holidayOn(day: string): HolidayCode | null {
  return holidaysBetween(day, day).find((h) => h.publicHoliday)?.code ?? null;
}

/** Monday to Friday, but not on a public holiday. A school that is open anyway takes attendance as always; nobody is chased for it. */
export function isSchoolDay(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return weekday >= 1 && weekday <= 5 && holidayOn(day) === null;
}

/** True from 10:00 Addis Ababa time, when unchecked classes are flagged. */
export function pastCheckTime(now: Date = new Date()): boolean {
  return new Date(now.getTime() + ADDIS_OFFSET_MS).getUTCHours() >= CHECK_HOUR;
}
