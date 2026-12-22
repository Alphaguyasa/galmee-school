import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ClassForm } from "@/components/class-form";
import { ClassRow } from "@/components/class-row";
import { currentSchoolYear } from "@/lib/school-year";
import { getSession } from "@/server/dal/session";
import { classSizes, listClasses } from "@/server/dal/students";

export default async function ClassesPage() {
  const [{ profile }, classes, sizes, t] = await Promise.all([getSession(), listClasses(), classSizes(currentSchoolYear()), getTranslations("students")]);
  if (profile.role === "staff") redirect("/students");

  return (
    <div className="grid max-w-md grid-cols-1 gap-4">
      <Link href="/students" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("backToRegister")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("manageClasses")}</h1>
      <ClassForm />
      {classes.length > 0 ? (
        <ul className="border-t">
          {classes.map((c) => (
            <ClassRow key={c.id} id={c.id} grade={c.grade} section={c.section} students={sizes.get(c.id) ?? 0} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
