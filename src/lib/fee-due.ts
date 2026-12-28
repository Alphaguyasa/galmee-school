import { shiftDay } from "@/lib/galmee/eth-calendar";
import { periodStartDay } from "@/lib/school-reports";

/** Days offered as the last day to pay. */
const DAYS = 45;

/**
 * The days a school can choose as the last day to pay for a period, from its first day (or today, when it has begun).
 * `usual` is the 10th of its first month, as most schools ask; when that is over, a week from today.
 */
export function dueDays(periodKey: string, today: string): { days: string[]; usual: string } {
  const start = periodStartDay(periodKey) ?? today;
  const from = start > today ? start : today;
  const tenth = shiftDay(start, 9);
  return { days: Array.from({ length: DAYS }, (_, i) => shiftDay(from, i)), usual: tenth > today ? tenth : shiftDay(today, 7) };
}
