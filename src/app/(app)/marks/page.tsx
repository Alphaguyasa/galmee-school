import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronDown } from "lucide-react";
import { MarksForm } from "@/components/marks-forms";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { currentSchoolYear } from "@/lib/school-year";
import { allowedSubjectIds } from "@/lib/teacher-subjects";
import { cn } from "@/lib/utils";
import { listMarkChanges, listMarks, listStaff, listSubjects, listTeacherSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";
import { TERMS, marksQuerySchema } from "@/server/validation";

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa" });

const chip = (active: boolean) =>
  cn(
    "flex min-h-12 shrink-0 items-center rounded-md border px-4 text-sm",
    active ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-accent",
  );

export default async function MarksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = marksQuerySchema.parse(await searchParams);
  const [{ profile, userId }, classes, assignments, t, locale] = await Promise.all([
    getSession(),
    listClasses(),
    listTeacherSubjects(),
    getTranslations("marks"),
    getLocale() as Promise<Locale>,
  ]);
  const [ts, tr, tro, tp] = await Promise.all([getTranslations("examSeats"), getTranslations("classResults"), getTranslations("classRoster"), getTranslations("marksProgress")]);
  const canManage = profile.role !== "staff";
  const selected = classes.find((c) => c.id === query.class) ?? classes[0];
  const term = query.term ?? 1;
  const gradeSubjects = selected ? await listSubjects(selected.grade) : [];
  // Teachers see only their own subjects once the school has given out subjects.
  const allowed = allowedSubjectIds(profile.role, userId, assignments);
  const subjects = allowed ? gradeSubjects.filter((s) => allowed.has(s.id)) : gradeSubjects;
  const subject = subjects.find((s) => s.id === query.subject) ?? subjects[0];
  const register = selected && subject ? await listRegister({ year: currentSchoolYear(), classId: selected.id }) : [];
  const saved = subject ? await listMarks(subject.id, term, register.map((r) => r.enrollmentId)) : {};
  const entered = Object.keys(saved).length;
  const [changes, staff] =
    canManage && subject
      ? await Promise.all([listMarkChanges(subject.id, term, register.map((r) => r.enrollmentId)), listStaff()])
      : [[], []];
  const studentName = new Map(register.map((r) => [r.enrollmentId, r.fullName]));
  const staffName = new Map(staff.map((p) => [p.userId, p.fullName]));
  const href = (p: { class?: string; subject?: string; term?: number }) =>
    `/marks?class=${p.class ?? selected?.id ?? ""}&term=${p.term ?? term}${p.subject ?? subject?.id ? `&subject=${p.subject ?? subject?.id}` : ""}`;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        {canManage ? (
          <div className="flex flex-wrap gap-x-4">
            <Link href={`/marks/progress?term=${term}`} className="flex min-h-12 items-center text-sm text-primary underline-offset-4 hover:underline">
              {tp("link")}
            </Link>
            <Link href="/marks/seats" prefetch={false} className="flex min-h-12 items-center text-sm text-primary underline-offset-4 hover:underline">
              {ts("title")}
            </Link>
            <Link href="/marks/subjects" className="flex h-12 items-center text-sm text-primary underline-offset-4 hover:underline">
              {t("subjects")}
            </Link>
          </div>
        ) : null}
      </div>

      {!selected ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noClasses")}</p>
      ) : (
        <>
          <nav aria-label={t("classes")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
            {classes.map((c) => (
              <Link
                key={c.id}
                href={`/marks?class=${c.id}&term=${term}`}
                aria-current={c.id === selected.id ? "page" : undefined}
                className={chip(c.id === selected.id)}
              >
                {c.grade} {c.section}
              </Link>
            ))}
          </nav>

          <nav aria-label={t("term")} className="grid grid-cols-2 gap-2 md:flex">
            {TERMS.map((n) => (
              <Link key={n} href={href({ term: n })} aria-current={n === term ? "page" : undefined} className={cn(chip(n === term), "justify-center")}>
                {t("termN", { n })}
              </Link>
            ))}
          </nav>

          {subjects.length === 0 ? (
            <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">
              {canManage
                ? t("noSubjectsForGrade")
                : allowed && gradeSubjects.length > 0
                  ? t("noOwnSubjects")
                  : t("noSubjectsAskOffice")}
            </p>
          ) : (
            <>
              <nav aria-label={t("subjects")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
                {subjects.map((s) => (
                  <Link
                    key={s.id}
                    href={href({ subject: s.id })}
                    aria-current={s.id === subject?.id ? "page" : undefined}
                    className={chip(s.id === subject?.id)}
                  >
                    {s.name}
                  </Link>
                ))}
              </nav>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p aria-live="polite" className="num text-sm font-semibold">
                  {t("entered", { entered, total: register.length })}
                </p>
                {register.length > 0 ? (
                  <Link
                    href={`/marks/report-cards?class=${selected.id}&term=${term}`}
                    className="flex h-12 items-center text-sm text-primary underline-offset-4 hover:underline"
                  >
                    {t("reportCards")}
                  </Link>
                ) : null}
                {register.length > 0 && canManage ? (
                  <Link
                    href={`/marks/results?class=${selected.id}&term=${term}`}
                    className="flex h-12 items-center text-sm text-primary underline-offset-4 hover:underline"
                  >
                    {tr("link")}
                  </Link>
                ) : null}
                {register.length > 0 && canManage ? (
                  <Link href={`/marks/roster?class=${selected.id}`} className="flex h-12 items-center text-sm text-primary underline-offset-4 hover:underline">
                    {tro("title")}
                  </Link>
                ) : null}
              </div>

              {register.length === 0 ? (
                <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("emptyClass")}</p>
              ) : subject ? (
                <MarksForm
                  key={`${selected.id}-${subject.id}-${term}`}
                  subjectId={subject.id}
                  term={term}
                  maxMark={subject.maxMark}
                  rows={register.map((r) => ({
                    enrollmentId: r.enrollmentId,
                    rollNo: r.rollNo,
                    fullName: r.fullName,
                    mark: saved[r.enrollmentId] ?? null,
                  }))}
                />
              ) : null}

              {canManage && changes.length > 0 ? (
                <details className="group border-t pt-3">
                  <summary className="flex h-12 cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
                    {t("changesHeading", { count: changes.length })}
                    <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <ul className="border-t text-sm">
                    {changes.map((c) => (
                      <li key={c.id} className="grid gap-0.5 border-b py-2">
                        <span className="flex flex-wrap justify-between gap-x-3">
                          <span className="font-semibold">{studentName.get(c.enrollmentId) ?? ""}</span>
                          <span className="num">
                            {c.oldMark === null ? t("changeNew", { mark: c.newMark }) : t("changeFromTo", { from: c.oldMark, to: c.newMark })}
                          </span>
                        </span>
                        <span className="num text-muted-foreground">
                          {t("changeBy", {
                            name: (c.changedBy && staffName.get(c.changedBy)) || t("changeByUnknown"),
                            date: formatEthiopianDate(c.changedAt, locale, { withEra: false }),
                            time: TIME.format(new Date(c.changedAt)),
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
