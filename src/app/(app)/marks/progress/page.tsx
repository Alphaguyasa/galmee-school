import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { marksProgress } from "@/lib/marks-progress";
import { currentSchoolYear } from "@/lib/school-year";
import { teachersBySubject } from "@/lib/teacher-subjects";
import { cn } from "@/lib/utils";
import { listMarkedCells, listStaff, listSubjects, listTeacherSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses, listEnrolled } from "@/server/dal/students";
import { marksQuerySchema } from "@/server/validation";

/** Before the report cards: which classes and subjects still miss marks, and whose they are (owner/manager). */
export default async function MarksProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const term = marksQuerySchema.parse(await searchParams).term ?? 1;
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/marks");
  const [classes, subjects, enrolled, assignments, staff, t, tm] = await Promise.all([
    listClasses(),
    listSubjects(),
    listEnrolled(currentSchoolYear()),
    listTeacherSubjects(),
    listStaff(),
    getTranslations("marksProgress"),
    getTranslations("marks"),
  ]);
  const marked = await listMarkedCells(term, enrolled.map((e) => e.enrollmentId));
  const rows = marksProgress(classes, subjects, enrolled, marked);
  const open = rows.filter((r) => r.open.length > 0);
  const finished = rows.filter((r) => r.open.length === 0);
  // Students without any subject would otherwise be missing here without a word.
  const seated = new Set(enrolled.map((e) => e.classId));
  const noSubjects = classes.filter((c) => seated.has(c.id) && !rows.some((r) => r.id === c.id));
  const teachers = teachersBySubject(assignments, new Map(staff.map((s) => [s.userId, s.fullName])));

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <Link href={`/marks?term=${term}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {tm("backToMarks")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <nav aria-label={tm("term")} className="flex flex-wrap gap-2">
        {[1, 2, 3, 4].map((n) => (
          <Link key={n} href={`/marks/progress?term=${n}`} prefetch={false} aria-current={n === term ? "page" : undefined} className={cn(buttonVariants({ variant: n === term ? "default" : "outline" }), "min-h-12")}>
            {tm("termN", { n })}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} message={t("empty")} />
      ) : (
        <>
          <p className="num font-semibold">{t("summary", { done: finished.length, total: rows.length })}</p>
          {open.length === 0 ? <p className="text-money-in">{t("allDone")}</p> : null}
          {open.map((c) => (
            <section key={c.id} aria-labelledby={`c-${c.id}`} className="grid gap-2 rounded-lg border bg-card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 id={`c-${c.id}`} className="text-lg font-semibold">
                  {c.grade} {c.section}
                </h2>
                <span className="num text-lg font-bold">{c.percent}%</span>
              </div>
              <p className="num text-sm text-muted-foreground">{t("row", { done: c.done, subjects: c.subjects })}</p>
              <ul className="grid divide-y">
                {c.open.map((s) => (
                  <li key={s.id}>
                    <Link href={`/marks?class=${c.id}&subject=${s.id}&term=${term}`} prefetch={false} className="grid min-h-12 content-center py-2 text-primary underline-offset-4 hover:underline">
                      <span className="num">{t("left", { name: s.name, entered: s.entered, students: c.students })}</span>
                      {teachers.get(s.id) ? <span className="text-sm text-muted-foreground">{teachers.get(s.id)!.map((p) => p.fullName).join(", ")}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {noSubjects.length > 0 ? (
            <p className="text-sm">
              <span className="font-semibold">{t("noSubjects")}: </span>
              {noSubjects.map((c) => `${c.grade} ${c.section}`).join(", ")} ·{" "}
              <Link href="/marks/subjects" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
                {tm("subjects")}
              </Link>
            </p>
          ) : null}
          {finished.length > 0 ? (
            <p className="text-sm">
              <span className="font-semibold">{t("finished")}: </span>
              {finished.map((c) => `${c.grade} ${c.section}`).join(", ")}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
