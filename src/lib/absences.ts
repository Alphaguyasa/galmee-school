/**
 * Students to follow up on: absent often in the last two weeks, or absent on each of the last school days marked
 * for their class. Built from the attendance marks only (a day nobody marked does not count either way).
 */
export type AbsenceMark = { enrollmentId: string; day: string; status: string };
export type AbsenceRow = { enrollmentId: string; absent: number; late: number; marked: number; streak: number; lastAbsent: string };

export const ABSENCE_RULES = { minAbsent: 3, minStreak: 2 } as const;

export function absencesToFollow(marks: AbsenceMark[]): AbsenceRow[] {
  const by = new Map<string, AbsenceMark[]>();
  for (const m of marks) {
    const list = by.get(m.enrollmentId) ?? [];
    list.push(m);
    by.set(m.enrollmentId, list);
  }
  const out: AbsenceRow[] = [];
  for (const [enrollmentId, list] of by) {
    const days = [...list].sort((a, b) => b.day.localeCompare(a.day)); // newest first
    const absent = days.filter((d) => d.status === "absent");
    if (absent.length === 0) continue;
    let streak = 0;
    for (const d of days) {
      if (d.status !== "absent") break;
      streak += 1;
    }
    if (absent.length < ABSENCE_RULES.minAbsent && streak < ABSENCE_RULES.minStreak) continue;
    out.push({ enrollmentId, absent: absent.length, late: days.filter((d) => d.status === "late").length, marked: days.length, streak, lastAbsent: absent[0].day });
  }
  // Still away right now first (longest streak), then most days missed
  return out.sort((a, b) => b.streak - a.streak || b.absent - a.absent || b.lastAbsent.localeCompare(a.lastAbsent));
}
