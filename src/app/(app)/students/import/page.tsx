import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { StudentImport } from "@/components/student-import";
import { currentSchoolYear } from "@/lib/school-year";
import { getSession } from "@/server/dal/session";
import { listClasses, listStudentNumbers } from "@/server/dal/students";

/** The import action runs on this page; a 500-row file needs more than the default time. */
export const maxDuration = 60;

export default async function ImportStudentsPage() {
  const [{ profile }, classes, t] = await Promise.all([getSession(), listClasses(), getTranslations("studentImport")]);
  if (profile.role === "staff" || classes.length === 0) redirect("/students");
  const takenStudentNos = await listStudentNumbers();

  return (
    <div className="grid max-w-xl gap-4">
      <Link href="/students" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="num text-sm text-muted-foreground">{t("intro", { year: currentSchoolYear() })}</p>
      </div>
      <StudentImport
        classes={classes.map((c) => ({ id: c.id, label: `${c.grade} ${c.section}` }))}
        takenStudentNos={takenStudentNos}
      />
    </div>
  );
}
