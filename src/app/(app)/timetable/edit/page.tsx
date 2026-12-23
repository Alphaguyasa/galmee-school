import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { TimetableEditor } from "@/components/timetable-editor";
import { periodsOf } from "@/lib/timetable";
import { listStaff, listSubjects, listTeacherSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";
import { hasTimetable, listLessonTimes, listSlots } from "@/server/dal/timetable";

export default async function EditTimetablePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await hasTimetable())) notFound();
  const [sp, { profile }, classes, slots, times, staff, assigned, t] = await Promise.all([
    searchParams,
    getSession(),
    listClasses(),
    listSlots(),
    listLessonTimes(),
    listStaff(),
    listTeacherSubjects(),
    getTranslations("timetable"),
  ]);
  if (profile.role === "staff") redirect("/timetable");
  const selected = classes.find((c) => c.id === sp.class);
  if (!selected) notFound();
  const subjects = await listSubjects(selected.grade);
  const own = slots.filter((s) => s.classId === selected.id);
  const nameOf = new Map(staff.map((p) => [p.userId, p.fullName]));
  // Only where one person teaches a subject is it clear who comes.
  const perSubject = new Map<string, string[]>();
  for (const a of assigned) perSubject.set(a.subjectId, [...(perSubject.get(a.subjectId) ?? []), nameOf.get(a.userId) ?? ""]);
  const subjectTeacher = Object.fromEntries([...perSubject].flatMap(([id, names]) => (names.length === 1 && names[0] ? [[id, names[0]]] : [])));
  const teachers = [...new Set([...staff.map((p) => p.fullName), ...slots.flatMap((s) => (s.teacherName ? [s.teacherName] : []))])].sort((a, b) => a.localeCompare(b));

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <Link href={`/timetable?class=${selected.id}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("title")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("editTitle", { name: `${selected.grade} ${selected.section}` })}</h1>
      {subjects.length === 0 ? (
        <p>
          {t("noSubjects")}{" "}
          <Link href="/marks/subjects" className="text-primary underline underline-offset-4">
            {t("toSubjects")}
          </Link>
        </p>
      ) : (
        <TimetableEditor
          classId={selected.id}
          start={own}
          others={slots.filter((s) => s.classId !== selected.id)}
          subjects={subjects.map(({ id, name }) => ({ id, name }))}
          teachers={teachers}
          subjectTeacher={subjectTeacher}
          classNames={Object.fromEntries(classes.map((c) => [c.id, `${c.grade} ${c.section}`]))}
          periods={periodsOf(own, times)}
        />
      )}
    </div>
  );
}
