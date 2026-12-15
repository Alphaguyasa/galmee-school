import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Phone, UserCheck } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { absencesToFollow } from "@/lib/absences";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisToday, currentSchoolYear, shiftDay } from "@/lib/school-year";
import { attendanceSince } from "@/server/dal/students";

export default async function AbsenceFollowUpPage() {
  const today = addisToday();
  const since = shiftDay(today, -14);
  const [{ marks, students, capped }, t, locale] = await Promise.all([
    attendanceSince(currentSchoolYear(), since),
    getTranslations("followUp"),
    getLocale() as Promise<Locale>,
  ]);
  const rows = absencesToFollow(marks).filter((r) => students.has(r.enrollmentId));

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
      {rows.length === 0 ? (
        <EmptyState icon={UserCheck} message={t("empty")} />
      ) : (
        <ListSheet>
          {rows.map((r) => {
            const s = students.get(r.enrollmentId)!;
            return (
              <ListRow
                key={r.enrollmentId}
                title={
                  <Link href={`/students/${s.studentId}`} className="underline-offset-4 hover:underline">
                    {s.fullName}
                  </Link>
                }
                sub={
                  <span className="grid gap-0.5">
                    <span>{s.classLabel} · {s.guardianName ?? t("noParent")}</span>
                    <span className={r.streak >= 2 ? "font-semibold text-urgent" : "font-semibold text-warn"}>
                      {r.streak >= 2 ? t("away", { count: r.streak }) : t("often", { absent: r.absent, marked: r.marked })}
                    </span>
                    <span className="text-xs text-muted-foreground">{t("last", { date: formatEthiopianDate(r.lastAbsent, locale) })}</span>
                  </span>
                }
                right={
                  s.guardianPhone ? (
                    <a
                      href={`tel:${s.guardianPhone}`}
                      aria-label={t("call", { name: s.guardianName ?? s.fullName })}
                      className="-my-2 flex size-12 items-center justify-center rounded-md text-primary active:bg-band"
                    >
                      <Phone className="size-5" aria-hidden />
                    </a>
                  ) : null
                }
              />
            );
          })}
        </ListSheet>
      )}
      {capped ? <p className="text-xs text-muted-foreground">{t("capped")}</p> : null}
    </div>
  );
}
