/** The weekly timetable: which subject and teacher a class has in each lesson. Pure, shared by the screens and the editor. */
export type Slot = { classId: string; weekday: number; period: number; subjectId: string; teacherId: string | null; teacherName: string | null };
export type LessonTime = { period: number; starts: string; ends: string };

export const MAX_PERIODS = 12;
/** Shown before a school has filled anything in. */
export const USUAL_PERIODS = 7;
/** Monday to Friday; Saturday (5) and Sunday (6) only where something is planned. */
export const SCHOOL_DAYS = [0, 1, 2, 3, 4] as const;

export const cellKey = (weekday: number, period: number) => `${weekday}.${period}`;
const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase();
/** One teacher, whether by account or by name: accounts are saved with the person's name too. */
export const teacherKey = (s: Pick<Slot, "teacherId" | "teacherName">): string | null => (s.teacherName?.trim() ? nameKey(s.teacherName) : s.teacherId);

/** The days that get a column: the school week, and a weekend day somebody has lessons on. */
export function weekdaysOf(slots: readonly Pick<Slot, "weekday">[]): number[] {
  return [...new Set<number>([...SCHOOL_DAYS, ...slots.map((s) => s.weekday)])].sort((a, b) => a - b);
}

/** How many lessons a day has on the screen: as many as have hours or are filled in, else the usual number. */
export function periodsOf(slots: readonly Pick<Slot, "period">[], times: readonly LessonTime[]): number {
  const most = Math.max(0, ...slots.map((s) => s.period), ...times.map((t) => t.period));
  return Math.min(MAX_PERIODS, most || USUAL_PERIODS);
}

export type Clash = { weekday: number; period: number; teacher: string; classIds: string[] };

/** A teacher in two classes at the same time. Shown, never refused: two sections are sometimes taught together. */
export function clashes(slots: readonly Slot[]): Clash[] {
  const at = new Map<string, { slot: Slot; classes: Set<string> }>();
  for (const s of slots) {
    const who = teacherKey(s);
    if (!who) continue;
    const key = `${s.weekday}.${s.period}.${who}`;
    const found = at.get(key) ?? { slot: s, classes: new Set<string>() };
    found.classes.add(s.classId);
    at.set(key, found);
  }
  return [...at.values()]
    .filter((f) => f.classes.size > 1)
    .map(({ slot, classes }) => ({ weekday: slot.weekday, period: slot.period, teacher: slot.teacherName ?? "", classIds: [...classes] }))
    .sort((a, b) => a.weekday - b.weekday || a.period - b.period || a.teacher.localeCompare(b.teacher));
}

/** The classes a teacher is already in at that time, other than `classId`. */
export function busyIn(others: readonly Slot[], weekday: number, period: number, teacher: string): string[] {
  const who = nameKey(teacher);
  return who ? [...new Set(others.filter((s) => s.weekday === weekday && s.period === period && teacherKey(s) === who).map((s) => s.classId))] : [];
}

/** Hours for `count` lessons in a row, from a start, with one break: the form is filled with these to correct by hand. */
export function evenHours(count: number, start: string, minutes: number, breakAfter: number, breakMinutes: number): LessonTime[] {
  const [h, m] = start.split(":").map(Number);
  const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  let at = h * 60 + m;
  const out: LessonTime[] = [];
  for (let period = 1; period <= count; period++) {
    if (at + minutes >= 24 * 60) break;
    out.push({ period, starts: clock(at), ends: clock(at + minutes) });
    at += minutes + (period === breakAfter ? breakMinutes : 0);
  }
  return out;
}

/** 'HH:MM' in Ethiopian hours, without the part of the day: 08:00 is 2:00. */
export function localClock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${(h + 6) % 12 || 12}:${String(m).padStart(2, "0")}`;
}

export type TodayLesson = { period: number; slot: Slot; starts: string | null; ends: string | null; state: "past" | "now" | "next" | "later" };

/**
 * One person's lessons of a day in order, with the one going on now and the one that comes next. `clock` is 'HH:MM'.
 * Without the hours of the lessons nothing can be called past or next.
 */
export function lessonsOfDay(own: readonly Slot[], times: readonly LessonTime[], weekday: number, clock: string): TodayLesson[] {
  const hours = new Map(times.map((t) => [t.period, t]));
  return own
    .filter((s) => s.weekday === weekday)
    .sort((a, b) => a.period - b.period || a.classId.localeCompare(b.classId))
    .map((slot) => {
      const h = hours.get(slot.period);
      const state = !h ? "later" : clock >= h.ends ? "past" : clock >= h.starts ? "now" : "next";
      return { period: slot.period, slot, starts: h?.starts ?? null, ends: h?.ends ?? null, state } as TodayLesson;
    })
    // Only the first one still to come is "next"; two classes taught together both are.
    .map((l, _, all) => (l.state === "next" && l.period !== all.find((x) => x.state === "next")?.period ? { ...l, state: "later" as const } : l));
}

/** Weekday (Monday 0) and 'HH:MM' in Addis Ababa. */
export function addisClock(now: Date): { weekday: number; clock: string } {
  const at = new Date(now.getTime() + 3 * 3_600_000);
  return { weekday: (at.getUTCDay() + 6) % 7, clock: at.toISOString().slice(11, 16) };
}
