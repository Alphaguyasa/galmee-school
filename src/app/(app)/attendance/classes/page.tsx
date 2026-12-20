import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarCheck } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { classAttendance, schoolRate } from "@/lib/class-attendance";
import { addisToday, currentSchoolYear, shiftDay } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { attendanceSince } from "@/server/dal/students";
import { classAttendanceQuerySchema, CLASS_ATTENDANCE_DAYS } from "@/server/validation";

/** Below these the rate is shown as a warning / as urgent. */
const WARN_BELOW = 90;
const URGENT_BELOW = 80;

export default async function ClassAttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { days } = classAttendanceQuerySchema.parse(await searchParams);
  const since = shiftDay(addisToday(), -days);
  const [{ marks, students, capped }, t] = await Promise.all([attendanceSince(currentSchoolYear(), since), getTranslations("classAttendance")]);
  const classOf = new Map([...students.values()].map((s) => [s.enrollmentId, s.classLabel]));
  const rows = classAttendance(marks, classOf);
  const overall = schoolRate(rows);
  const tone = (rate: number | null) =>
    rate == null ? "text-muted-foreground" : rate < URGENT_BELOW ? "text-urgent" : rate < WARN_BELOW ? "text-warn" : "text-money-in";

  return (
    <div className="grid max-w-2xl gap-4">
      <Link href="/attendance" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <nav aria-label={t("period")} className="flex flex-wrap gap-2">
        {CLASS_ATTENDANCE_DAYS.map((d) => (
          <Link
            key={d}
            href={`/attendance/classes?days=${d}`}
            aria-current={d === days ? "page" : undefined}
            className={cn(
              "flex h-11 items-center rounded-md border px-4 text-sm font-semibold",
              d === days ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {t("lastDays", { count: d })}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState icon={CalendarCheck} message={t("empty")} />
      ) : (
        <>
          <p className="text-lg">
            {t("school")}: <span className={cn("num font-bold", tone(overall))}>{overall == null ? "—" : `${overall}%`}</span>
          </p>
          <ListSheet>
            {rows.map((r) => (
              <ListRow
                key={r.classLabel}
                title={r.classLabel}
                sub={
                  <span className="grid gap-0.5">
                    <span>{t("counts", { present: r.present, late: r.late, absent: r.absent })}</span>
                    <span className="text-xs text-muted-foreground">
                      {t("marked", { days: r.daysMarked, students: r.students })}
                      {r.excused ? ` · ${t("excused", { count: r.excused })}` : ""}
                    </span>
                  </span>
                }
                right={<span className={cn("num text-xl font-bold", tone(r.rate))}>{r.rate == null ? "—" : `${r.rate}%`}</span>}
              />
            ))}
          </ListSheet>
        </>
      )}
      {capped ? <p className="text-xs text-muted-foreground">{t("capped")}</p> : null}
    </div>
  );
}
