import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Clock, Pencil, TriangleAlert, UserX } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { cellKey, clashes, localClock, periodsOf, weekdaysOf } from "@/lib/timetable";
import { cn } from "@/lib/utils";
import { listSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";
import { listLessonTimes, listSlots } from "@/server/dal/timetable";

/** The week of a class, or a teacher's own lessons in all classes (`who=me`). */
export default async function TimetablePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, { profile, tenant, userId }, classes, slots, times, subjects, t] = await Promise.all([
    searchParams,
    getSession(),
    listClasses(),
    listSlots(),
    listLessonTimes(),
    listSubjects(),
    getTranslations("timetable"),
  ]);
  const office = profile.role === "owner" || profile.role === "manager";
  const own = slots.filter((s) => s.teacherId === userId);
  const asked = classes.find((c) => c.id === sp.class);
  // A teacher opens their own lessons first, the office a class.
  const mine = own.length > 0 && !asked && (sp.who === "me" || !office);
  const selected = mine ? undefined : (asked ?? classes[0]);
  const shown = mine ? own : slots.filter((s) => s.classId === selected?.id);
  const className = new Map(classes.map((c) => [c.id, `${c.grade} ${c.section}`]));
  const subjectName = new Map(subjects.map((s) => [s.id, s.name]));
  const by = new Map<string, typeof shown>();
  for (const s of shown) by.set(cellKey(s.weekday, s.period), [...(by.get(cellKey(s.weekday, s.period)) ?? []), s]);
  const days = weekdaysOf(shown);
  const periods = Array.from({ length: periodsOf(shown, times) }, (_, i) => i + 1);
  const hours = new Map(times.map((x) => [x.period, x]));
  const twice = office ? clashes(slots) : [];
  const title = mine ? t("mine") : selected ? className.get(selected.id)! : "";
  const cell = "border border-foreground/40 px-1.5 py-1.5 align-top";
  const chip = (on: boolean) => cn(buttonVariants({ variant: on ? "default" : "outline" }), "min-h-12");

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-semibold print:hidden">{t("title")}</h1>
      {classes.length === 0 ? (
        <p>{t("noClasses")}</p>
      ) : (
        <>
          <nav aria-label={t("title")} className="flex flex-wrap gap-2 print:hidden">
            {own.length > 0 ? (
              <Link href="/timetable?who=me" aria-current={mine ? "page" : undefined} className={chip(mine)}>
                {t("mine")}
              </Link>
            ) : null}
            {classes.map((c) => (
              <Link key={c.id} href={`/timetable?class=${c.id}`} prefetch={false} aria-current={c.id === selected?.id ? "page" : undefined} className={chip(c.id === selected?.id)}>
                {c.grade} {c.section}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap gap-2 print:hidden">
            {office && selected ? (
              <Link href={`/timetable/edit?class=${selected.id}`} className={cn(buttonVariants({ size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
                <Pencil className="size-5 shrink-0" aria-hidden />
                {t(shown.length > 0 ? "edit" : "make", { name: title })}
              </Link>
            ) : null}
            {office ? (
              <Link href="/timetable/hours" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
                <Clock className="size-5 shrink-0" aria-hidden />
                {t("hours")}
              </Link>
            ) : null}
            {office && slots.length > 0 ? (
              <Link href="/timetable/cover" prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
                <UserX className="size-5 shrink-0" aria-hidden />
                {t("coverTitle")}
              </Link>
            ) : null}
            {shown.length > 0 ? <PrintButton label={t("print")} /> : null}
          </div>
          {twice.length > 0 ? (
            <section aria-labelledby="twice" className="grid gap-1 rounded-md border border-warn p-3 text-sm print:hidden">
              <h2 id="twice" className="flex items-start gap-2 font-semibold">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                {t("twice")}
              </h2>
              <ul>
                {twice.slice(0, 10).map((c) => (
                  <li key={`${c.weekday}.${c.period}.${c.teacher}`}>
                    {t("twiceLine", { teacher: c.teacher, day: t(`days.${c.weekday}`), n: c.period, classes: c.classIds.map((id) => className.get(id) ?? "?").join(", ") })}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {shown.length === 0 ? (
            <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t(office ? "emptyOffice" : "empty")}</p>
          ) : (
            <div role="region" aria-label={title} tabIndex={0} className="class-list-wide relative overflow-x-auto rounded-lg border bg-card p-3 print:overflow-visible print:border-0 print:p-0">
              <p className="flex flex-wrap justify-between gap-x-6 pb-2">
                <span className="font-bold">{tenant.name}</span>
                <span>
                  {t("title")} · {mine ? profile.fullName : title}
                </span>
              </p>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th scope="col" className={cn(cell, "w-14")}>
                      <span className="sr-only">{t("lessonHead")}</span>
                    </th>
                    {days.map((d) => (
                      <th key={d} scope="col" className={cn(cell, "min-w-24 text-left")}>
                        {t(`days.${d}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p) => (
                    <tr key={p} className="break-inside-avoid">
                      <th scope="row" className={cn(cell, "num text-left font-bold")}>
                        {p}
                        {hours.has(p) ? (
                          <span className="block text-xs font-normal whitespace-nowrap text-muted-foreground">
                            {localClock(hours.get(p)!.starts)}–{localClock(hours.get(p)!.ends)}
                          </span>
                        ) : null}
                      </th>
                      {days.map((d) => (
                        <td key={d} className={cell}>
                          {(by.get(cellKey(d, p)) ?? []).map((s) => (
                            <span key={s.classId} className="block">
                              <span className="block font-semibold break-words">{subjectName.get(s.subjectId) ?? "?"}</span>
                              <span className="block text-xs break-words text-muted-foreground">{mine ? className.get(s.classId) : s.teacherName}</span>
                            </span>
                          ))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {times.length > 0 ? <p className="pt-2 text-xs text-muted-foreground">{t("ethHours")}</p> : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
