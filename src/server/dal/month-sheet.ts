import "server-only";
import { monthPeriod, untilToday } from "@/lib/galmee/eth-calendar";
import { monthSheet, type MonthSheet } from "@/lib/month-sheet";
import { addisToday } from "@/lib/school-year";
import { listAttendanceBetween, listRegister } from "./students";

/** One Ethiopian year of months, Pagume included. */
export const MONTHS_BACK = 13;

/** How many months back an address asks for: 0 (this month) when it is missing or not a number. */
export const monthsBack = (value: unknown): number => (typeof value === "string" && /^\d{1,2}$/.test(value) ? Math.min(Number(value), MONTHS_BACK) : 0);

/** The Ethiopian month `back` months ago, up to today. */
export function sheetPeriod(back: number) {
  const today = addisToday();
  return untilToday(monthPeriod(today, -back), today);
}

/** The attendance register of one class for that month. */
export async function getMonthSheet(classId: string, period: ReturnType<typeof sheetPeriod>): Promise<MonthSheet> {
  const register = await listRegister({ year: period.ethYear, classId });
  const marks = await listAttendanceBetween(register.map((r) => r.enrollmentId), period.fromDay, period.toDay);
  return monthSheet(register, marks, period.fromDay, period.toDay);
}
