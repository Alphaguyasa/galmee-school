import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { LessonHoursForm } from "@/components/lesson-hours-form";
import { getSession } from "@/server/dal/session";
import { hasTimetable, listLessonTimes } from "@/server/dal/timetable";

export default async function LessonHoursPage() {
  if (!(await hasTimetable())) notFound();
  const [{ profile }, times, t] = await Promise.all([getSession(), listLessonTimes(), getTranslations("timetable")]);
  if (profile.role === "staff") redirect("/timetable");
  return (
    <div className="grid max-w-md gap-4">
      <Link href="/timetable" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("title")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("hours")}</h1>
      <LessonHoursForm start={times} />
    </div>
  );
}
