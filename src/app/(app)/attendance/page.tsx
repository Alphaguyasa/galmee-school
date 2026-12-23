import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarDays, ChartColumn, MessageSquareText, UserSearch } from "lucide-react";
import { AttendanceDay } from "@/components/attendance-day";
import { buttonVariants } from "@/components/ui/button";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { listAttendance, listClasses, listRegister } from "@/server/dal/students";
import { attendanceQuerySchema } from "@/server/validation";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = attendanceQuerySchema.parse(await searchParams);
  const today = addisToday();
  const day = query.day ?? today;
  const [classes, t] = await Promise.all([
    listClasses(),
    getTranslations("attendance"),
  ]);
  const tf = await getTranslations("followUp");
  const tca = await getTranslations("classAttendance");
  const tms = await getTranslations("monthSheet");
  const tpm = await getTranslations("parentMessages");
  const selected = classes.find((c) => c.id === query.class) ?? classes[0];
  const register = selected ? await listRegister({ year: currentSchoolYear(), classId: selected.id }) : [];
  const saved = await listAttendance(day, register.map((r) => r.enrollmentId));

  // Today's address carries no day, so the copy kept on the phone is found again tomorrow.
  const classHref = (id: string) => `/attendance?class=${id}${day === today ? "" : `&day=${day}`}`;

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <div className="flex flex-wrap gap-2">
        <Link href="/attendance/follow-up" className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
          <UserSearch className="size-4" aria-hidden />
          {tf("link")}
        </Link>
        <Link href="/parents/messages?about=absent" prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 w-fit whitespace-normal")}>
          <MessageSquareText className="size-4" aria-hidden />
          {tpm("absentLink")}
        </Link>
        <Link href="/attendance/classes" className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
          <ChartColumn className="size-4" aria-hidden />
          {tca("link")}
        </Link>
        {selected ? (
          <Link href={`/attendance/month?class=${selected.id}`} className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
            <CalendarDays className="size-4" aria-hidden />
            {tms("link")}
          </Link>
        ) : null}
      </div>

      {!selected ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noClasses")}</p>
      ) : (
        <AttendanceDay
          key={`${selected.id}-${day}-${today}`}
          classId={selected.id}
          day={day}
          today={today}
          rows={register.map((r) => ({
            enrollmentId: r.enrollmentId,
            rollNo: r.rollNo,
            fullName: r.fullName,
            status: saved[r.enrollmentId] ?? "present",
            saved: r.enrollmentId in saved,
          }))}
        >
          <nav aria-label={t("title")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
            {classes.map((c) => (
              <Link
                key={c.id}
                href={classHref(c.id)}
                aria-current={c.id === selected.id ? "page" : undefined}
                className={cn(
                  "flex h-12 shrink-0 items-center rounded-md border px-4 text-sm",
                  c.id === selected.id ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-accent",
                )}
              >
                {c.grade} {c.section}
              </Link>
            ))}
          </nav>
        </AttendanceDay>
      )}
    </div>
  );
}
