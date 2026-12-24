"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarClock } from "lucide-react";
import { holidayOn } from "@/lib/attendance-board";
import { addisToday } from "@/lib/school-year";
import { addisClock, lessonsOfDay, localClock, type LessonTime, type Slot } from "@/lib/timetable";
import { cn } from "@/lib/utils";

const everyMinute = (onChange: () => void) => {
  const timer = setInterval(onChange, 20_000);
  return () => clearInterval(timer);
};
const thisMinute = () => Math.floor(Date.now() / 60_000);

/**
 * A teacher's lessons of today on the home screen: what is on now, what comes next, with the class one tap away. The day and
 * the hour are the phone's, so the copy kept for no network is still right tomorrow.
 */
export function MyLessonsToday({ own, times, classNames, subjectNames, madeAt }: { own: Slot[]; times: LessonTime[]; classNames: Record<string, string>; subjectNames: Record<string, string>; /** Minutes since 1970 when the page was made. */ madeAt: number }) {
  const t = useTranslations("timetable");
  const minute = useSyncExternalStore(everyMinute, thisMinute, () => madeAt);
  const now = new Date(minute * 60_000);
  const { weekday, clock } = addisClock(now);
  const lessons = lessonsOfDay(own, times, weekday, clock);
  if (lessons.length === 0 || holidayOn(addisToday(now))) return null;
  return (
    <section aria-labelledby="my-lessons" className="grid gap-2 md:max-w-md">
      <h2 id="my-lessons" className="flex items-center gap-2 text-lg font-bold">
        <CalendarClock className="size-5 text-muted-foreground" aria-hidden />
        {t("todayMine")}
      </h2>
      <ol className="border-t">
        {lessons.map((l) => (
          <li key={`${l.period}.${l.slot.classId}`} className={cn("grid grid-cols-[4.5rem_1fr] border-b", l.state === "past" && "text-muted-foreground")}>
            <span className={cn("num flex flex-col justify-center border-r-2 border-margin py-2 text-sm", l.state === "now" && "border-primary font-bold")}>
              {l.starts && l.ends ? (
                <>
                  <span>{localClock(l.starts)}</span>
                  <span className="text-muted-foreground">{localClock(l.ends)}</span>
                </>
              ) : (
                t("lesson", { n: l.period })
              )}
            </span>
            <div className="grid gap-0.5 py-2 pl-3">
              <p className="break-words">
                <span className="font-bold">{classNames[l.slot.classId] ?? "?"}</span> · {subjectNames[l.slot.subjectId] ?? "?"}
              </p>
              {l.state === "now" || l.state === "next" ? <p className={cn("text-sm font-semibold", l.state === "now" && "text-primary")}>{t(l.state === "now" ? "onNow" : "comesNext")}</p> : null}
              <p className="flex flex-wrap gap-x-5 text-sm">
                <Link href={`/attendance?class=${l.slot.classId}`} prefetch={false} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
                  {t("toAttendance")}
                </Link>
                <Link href={`/marks?class=${l.slot.classId}&subject=${l.slot.subjectId}`} prefetch={false} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
                  {t("toMarks")}
                </Link>
              </p>
            </div>
          </li>
        ))}
      </ol>
      {times.length > 0 ? <p className="text-sm text-muted-foreground">{t("ethHours")}</p> : null}
    </section>
  );
}
