import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { CoverPlanForm } from "@/components/cover-plan";
import { Button } from "@/components/ui/button";
import { addisClock, coverPlan, localClock, teachersOf, weekdaysOf } from "@/lib/timetable";
import { listSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";
import { listLessonTimes, listSlots } from "@/server/dal/timetable";

/** A teacher does not come: which classes have nobody today, and who is free to take them (owner and managers). */
export default async function CoverPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, { profile, tenant }, slots, times, classes, subjects, t] = await Promise.all([
    searchParams,
    getSession(),
    listSlots(),
    listLessonTimes(),
    listClasses(),
    listSubjects(),
    getTranslations("timetable"),
  ]);
  if (profile.role === "staff") redirect("/timetable");
  const days = weekdaysOf(slots);
  const today = addisClock(new Date()).weekday;
  const asked = days.find((d) => String(d) === sp.day);
  const day = asked ?? (days.includes(today) ? today : days[0]);
  const teachers = teachersOf(slots);
  const wanted = new Set([sp.away ?? []].flat());
  const away = new Set(teachers.filter((x) => wanted.has(x.key)).map((x) => x.key));
  const className = new Map(classes.map((c) => [c.id, `${c.grade} ${c.section}`]));
  const subjectName = new Map(subjects.map((s) => [s.id, s.name]));
  const hours = new Map(times.map((x) => [x.period, `${localClock(x.starts)}–${localClock(x.ends)}`]));
  const nameOf = new Map(teachers.map((x) => [x.key, x.name]));
  const lessons = coverPlan(slots, day, away).map((l) => ({
    ...l,
    id: `${l.period}.${l.classId}`,
    className: className.get(l.classId) ?? "?",
    subject: subjectName.get(l.subjectId) ?? "?",
    hours: hours.get(l.period) ?? null,
    away: nameOf.get(l.awayKey) ?? "",
  }));

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1 print:hidden">
        <Link href="/timetable" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
          <ArrowLeft className="size-4" aria-hidden />
          {t("title")}
        </Link>
        <h1 className="text-2xl font-semibold">{t("coverTitle")}</h1>
        <p className="text-muted-foreground">{t("coverIntro")}</p>
      </div>
      {teachers.length === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("coverNoTeachers")}</p>
      ) : (
        <>
          <form className="grid gap-4 print:hidden">
            <label className="grid gap-1.5 text-sm font-medium sm:max-w-xs">
              {t("day")}
              <select name="day" defaultValue={day} className="h-12 rounded-md border border-input bg-card px-3 text-base">
                {days.map((d) => (
                  <option key={d} value={d}>
                    {t(`days.${d}`)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">{t("coverWho")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {teachers.map((x) => (
                  <label key={x.key} className="flex min-h-12 items-center gap-3 rounded-md border bg-card px-3 has-[:checked]:border-primary has-[:checked]:bg-accent">
                    <input type="checkbox" name="away" value={x.key} defaultChecked={away.has(x.key)} className="size-5 shrink-0 accent-primary" />
                    <span className="min-w-0 break-words">{x.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" size="lg" className="justify-self-start">
              {t("coverShow")}
            </Button>
          </form>
          {away.size === 0 ? null : lessons.length === 0 ? (
            <p role="status" className="rounded-md border bg-card p-3">{t("coverNothing", { day: t(`days.${day}`) })}</p>
          ) : (
            <CoverPlanForm key={`${day}.${[...away].join(".")}`} school={tenant.name} day={t(`days.${day}`)} lessons={lessons} />
          )}
        </>
      )}
    </div>
  );
}
