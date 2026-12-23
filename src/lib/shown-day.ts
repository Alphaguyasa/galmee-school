import { addisToday } from "@/lib/school-year";

/**
 * The day a screen is about, on the phone. A screen opened from the copy kept on the phone (no network), or left open
 * overnight, still carries the day it was made; when that was its "today", it must now be about the real today, or a
 * teacher marks yesterday. A day somebody chose stays. A phone whose clock runs behind changes nothing.
 */
export function shownDay(day: string, madeOn: string, now: Date = new Date()): { day: string; moved: boolean } {
  const real = addisToday(now);
  return day === madeOn && real > madeOn ? { day: real, moved: true } : { day, moved: false };
}
