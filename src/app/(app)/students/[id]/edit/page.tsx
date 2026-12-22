import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { StudentForm } from "@/components/student-form";
import { StudentStatus } from "@/components/student-status";
import { getSession } from "@/server/dal/session";
import { getStudentForEdit } from "@/server/dal/student-edit";
import { listClasses } from "@/server/dal/students";
import { uuidParam } from "@/server/validation";

export default async function EditStudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  const [{ profile }, student, classes, t] = await Promise.all([getSession(), getStudentForEdit(id), listClasses(), getTranslations("students")]);
  if (profile.role === "staff") redirect(`/students/${id}`);
  if (!student) notFound();
  const options = classes.map((c) => ({ id: c.id, label: `${c.grade} ${c.section}` }));
  // A class switched off since then must still show as the student's class.
  if (!options.some((c) => c.id === student.classId)) options.unshift({ id: student.classId, label: student.classLabel });

  return (
    <div className="grid max-w-md gap-4">
      <Link href={`/students/${id}`} className="flex min-h-12 items-center gap-2 justify-self-start text-sm break-words text-primary">
        <ArrowLeft className="size-4 shrink-0" aria-hidden />
        {student.fullName}
      </Link>
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <StudentForm classes={options} student={student} />
      {student.status === "graduated" ? null : <StudentStatus studentId={id} name={student.fullName} left={student.status === "left"} />}
    </div>
  );
}
