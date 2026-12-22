import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { AssignTeacherForm, RemoveTeacherButton, SubjectForm } from "@/components/marks-forms";
import { SubjectEditor } from "@/components/subject-editor";
import { teachersBySubject } from "@/lib/teacher-subjects";
import { listStaff, listSubjects, listTeacherSubjects, subjectsWithMarks } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";

export default async function SubjectsPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/marks");
  const [subjects, classes, staff, assignments, t] = await Promise.all([
    listSubjects(),
    listClasses(),
    listStaff(),
    listTeacherSubjects(),
    getTranslations("marks"),
  ]);
  const withMarks = await subjectsWithMarks(subjects.map((s) => s.id));
  const grades = [...new Set(classes.map((c) => c.grade))];
  const teachers = staff.filter((p) => p.role === "staff");
  const bySubject = teachersBySubject(assignments, new Map(teachers.map((p) => [p.userId, p.fullName])));

  return (
    <div className="grid max-w-md gap-4">
      <Link href="/marks" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("backToMarks")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("subjects")}</h1>
      {subjects.length > 0 ? (
        <ul className="border-t">
          {subjects.map((s) => {
            const taughtBy = bySubject.get(s.id) ?? [];
            return (
              <li key={s.id} className="grid gap-1 border-b py-2">
                <div className="grid min-h-10 grid-cols-[1fr_auto] items-center gap-2">
                  <span className="grid min-w-0">
                    <span className="truncate font-semibold">{s.name}</span>
                    <span className="truncate text-sm text-muted-foreground">{s.grade ?? t("allGrades")}</span>
                  </span>
                  <span className="num text-sm text-muted-foreground">{t("outOf", { max: s.maxMark })}</span>
                </div>
                {taughtBy.length > 0 ? (
                  <ul aria-label={t("teachersOf", { subject: s.name })} className="flex flex-wrap gap-1">
                    {taughtBy.map((a) => (
                      <li key={a.id} className="flex items-center rounded-md border bg-card pl-3 text-sm">
                        {a.fullName}
                        <RemoveTeacherButton id={a.id} label={t("removeTeacher", { name: a.fullName, subject: s.name })} />
                      </li>
                    ))}
                  </ul>
                ) : null}
                <SubjectEditor id={s.id} name={s.name} maxMark={s.maxMark} hasMarks={withMarks.has(s.id)} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noSubjects")}</p>
      )}
      <h2 className="text-lg font-semibold">{t("addSubject")}</h2>
      <SubjectForm grades={grades} />

      {subjects.length > 0 ? (
        <section aria-labelledby="teachers-heading" className="grid gap-3 border-t pt-4">
          <h2 id="teachers-heading" className="text-lg font-semibold">
            {t("teachersHeading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {assignments.length > 0 ? t("teachersRuleOn") : t("teachersRuleOff")}
          </p>
          {teachers.length > 0 ? (
            <AssignTeacherForm teachers={teachers} subjects={subjects} />
          ) : (
            <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noTeachers")}</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
