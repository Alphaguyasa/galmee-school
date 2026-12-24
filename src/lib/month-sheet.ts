import { holidayOn } from "@/lib/attendance-board";
import type { HolidayCode } from "@/lib/galmee/holidays";
import { isoToEth, isoToJdn, shiftDay } from "@/lib/galmee/eth-calendar";

export type SheetStatus = "present" | "absent" | "late" | "excused";
export type SheetStudent = { enrollmentId: string; rollNo: number | null; fullName: string };
export type SheetMark = { enrollmentId: string; day: string; status: string };
export type SheetDay = { iso: string; day: number; /** A public holiday on which no attendance was taken. */ holiday?: HolidayCode };
export type SheetRow = SheetStudent & { marks: (SheetStatus | null)[]; present: number; absent: number; late: number; excused: number };
export type MonthSheet = { days: SheetDay[]; rows: SheetRow[]; /** Marked student-days, and how many of them the student was there. */ marked: number; there: number };

const isStatus = (s: string): s is SheetStatus => s === "present" || s === "absent" || s === "late" || s === "excused";

/** Monday to Friday, and any other day on which attendance was taken (a Saturday class). */
export function sheetDays(fromDay: string, toDay: string, marked: ReadonlySet<string>): SheetDay[] {
  const out: SheetDay[] = [];
  for (let iso = fromDay; iso <= toDay; iso = shiftDay(iso, 1)) {
    // Julian day 0 was a Monday.
    if (isoToJdn(iso) % 7 < 5 || marked.has(iso)) {
      const holiday = marked.has(iso) ? null : holidayOn(iso);
      out.push({ iso, day: isoToEth(iso).day, ...(holiday ? { holiday } : {}) });
    }
  }
  return out;
}

/** The attendance register of one class for one month: a row per student, a column per school day, and the totals. */
export function monthSheet(students: readonly SheetStudent[], marks: readonly SheetMark[], fromDay: string, toDay: string): MonthSheet {
  const by = new Map<string, Map<string, SheetStatus>>();
  const markedDays = new Set<string>();
  const known = new Set(students.map((s) => s.enrollmentId));
  for (const m of marks) {
    if (!isStatus(m.status) || !known.has(m.enrollmentId) || m.day < fromDay || m.day > toDay) continue;
    markedDays.add(m.day);
    if (!by.has(m.enrollmentId)) by.set(m.enrollmentId, new Map());
    by.get(m.enrollmentId)!.set(m.day, m.status);
  }
  const days = sheetDays(fromDay, toDay, markedDays);
  const rows = students.map((s): SheetRow => {
    const own = days.map((d) => by.get(s.enrollmentId)?.get(d.iso) ?? null);
    const count = (k: SheetStatus) => own.filter((x) => x === k).length;
    return { ...s, marks: own, present: count("present"), absent: count("absent"), late: count("late"), excused: count("excused") };
  });
  return {
    days,
    rows,
    marked: rows.reduce((n, r) => n + r.present + r.absent + r.late + r.excused, 0),
    there: rows.reduce((n, r) => n + r.present + r.late, 0),
  };
}

/** The words of the Excel sheet, in the reader's language. */
export type MonthSheetWords = { roll: string; name: string; there: string; share: string } & Record<SheetStatus, string>;

/** The register as the rows of an Excel sheet: the same columns as on paper, the days as numbers, every mark as its letter. */
export function monthSheetRows(sheet: MonthSheet, short: Record<SheetStatus, string>, words: MonthSheetWords, holidays: string | null = null): (string | number | null)[][] {
  return [
    [words.roll, words.name, ...sheet.days.map((d) => d.day), words.there, words.absent, words.late, words.excused, words.share],
    ...sheet.rows.map((r) => {
      const marked = r.present + r.absent + r.late + r.excused;
      return [
        r.rollNo, r.fullName, ...r.marks.map((m) => (m ? short[m] : null)), r.present + r.late, r.absent, r.late, r.excused,
        marked > 0 ? Math.round(((r.present + r.late) / marked) * 1000) / 10 : null,
      ];
    }),
    ...(holidays ? [[], [null, holidays]] : []),
  ];
}

/** "28 Genna, 11 Timket": the holidays of the sheet by day, or null when there are none. */
export function sheetHolidays(sheet: Pick<MonthSheet, "days">, nameOf: (code: HolidayCode) => string): string | null {
  return sheet.days.flatMap((d) => (d.holiday ? [`${d.day} ${nameOf(d.holiday)}`] : [])).join(", ") || null;
}
