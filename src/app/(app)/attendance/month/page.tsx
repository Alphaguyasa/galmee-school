import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthMonth } from "@/lib/galmee/eth-calendar";
import { HOLIDAY_NAMES } from "@/lib/galmee/holidays";
import { sheetHolidays, type MonthSheet, type SheetStatus } from "@/lib/month-sheet";
import { cn } from "@/lib/utils";
import { getMonthSheet, MONTHS_BACK, monthsBack, sheetPeriod } from "@/server/dal/month-sheet";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";

/** The attendance register of one class for one Ethiopian month, as schools keep it on paper. */
export default async function MonthSheetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, session, classes, t, ta, locale] = await Promise.all([
    searchParams,
    getSession(),
    listClasses(),
    getTranslations("monthSheet"),
    getTranslations("attendance"),
    getLocale() as Promise<Locale>,
  ]);
  const back = monthsBack(sp.back);
  const selected = classes.find((c) => c.id === sp.class) ?? classes[0];
  const period = sheetPeriod(back);
  const sheet: MonthSheet = selected ? await getMonthSheet(selected.id, period) : { days: [], rows: [], marked: 0, there: 0 };
  const month = formatEthMonth(period.ethYear, period.ethMonth, locale);
  const short: Record<SheetStatus, string> = { present: "·", absent: t("aShort"), late: t("lShort"), excused: t("eShort") };
  const href = (classId: string, n: number) => `/attendance/month?class=${classId}${n ? `&back=${n}` : ""}`;
  const holidays = sheetHolidays(sheet, (code) => HOLIDAY_NAMES[code][locale]);
  const closed = "bg-muted print:bg-neutral-200 print:[print-color-adjust:exact]";
  const cell = "border border-foreground/60 px-1 py-1 text-center";

  return (
    <div className="grid grid-cols-1 gap-4">
      <Link href={selected ? `/attendance?class=${selected.id}` : "/attendance"} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold print:hidden">{t("title")}</h1>
      {!selected ? (
        <p>{ta("noClasses")}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 print:hidden md:max-w-md">
            {back < MONTHS_BACK ? (
              <Link href={href(selected.id, back + 1)} prefetch={false} aria-label={t("earlier")} className={buttonVariants({ variant: "outline", size: "icon" })}>
                <ChevronLeft aria-hidden />
              </Link>
            ) : (
              <span className="size-12" aria-hidden />
            )}
            <p className="text-center font-semibold">{month}</p>
            {back > 0 ? (
              <Link href={href(selected.id, back - 1)} prefetch={false} aria-label={t("later")} className={buttonVariants({ variant: "outline", size: "icon" })}>
                <ChevronRight aria-hidden />
              </Link>
            ) : (
              <span className="size-12" aria-hidden />
            )}
          </div>
          <nav aria-label={t("title")} className="flex flex-wrap gap-2 print:hidden">
            {classes.map((c) => (
              <Link key={c.id} href={href(c.id, back)} prefetch={false} aria-current={c.id === selected.id ? "page" : undefined} className={cn(buttonVariants({ variant: c.id === selected.id ? "default" : "outline" }), "min-h-12")}>
                {c.grade} {c.section}
              </Link>
            ))}
          </nav>
          {sheet.rows.length === 0 ? (
            <p>{t("empty")}</p>
          ) : sheet.marked === 0 ? (
            <p>{t("none")}</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 print:hidden">
                <PrintButton label={t("print")} />
                {[
                  { id: selected.id, label: t("file") },
                  ...(classes.length > 1 ? [{ id: "all", label: t("fileAll") }] : []),
                ].map((f) => (
                  // A plain link: the answer is a file, not a page.
                  <a key={f.id} href={`/attendance/month/file?class=${f.id}&back=${back}`} download className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
                    <Download className="size-5 shrink-0" aria-hidden />
                    {f.label}
                  </a>
                ))}
              </div>
              <div role="region" aria-label={t("title")} tabIndex={0} className="class-list-wide relative overflow-x-auto rounded-lg border bg-card p-3 print:overflow-visible print:border-0 print:p-0">
                <p className="flex flex-wrap justify-between gap-x-6">
                  <span className="font-bold">{session.tenant.name}</span>
                  <span>
                    {selected.grade} {selected.section} · {month}
                  </span>
                </p>
                <p className="num py-1 text-sm">{t("share", { percent: Math.round((sheet.there / sheet.marked) * 1000) / 10 })}</p>
                <table className="w-full border-collapse text-sm print:text-xs">
                  <thead>
                    <tr>
                      <th scope="col" className={cell}>{t("roll")}</th>
                      <th scope="col" className={cn(cell, "text-left")}>{t("name")}</th>
                      {sheet.days.map((d) => (
                        <th key={d.iso} scope="col" className={cn(cell, "num min-w-6 font-semibold", d.holiday && closed)}>{d.day}</th>
                      ))}
                      <th scope="col" className={cell}>{t("there")}</th>
                      {(["absent", "late", "excused"] as const).map((k) => (
                        <th key={k} scope="col" className={cell}>
                          <span aria-hidden>{short[k]}</span>
                          <span className="sr-only">{ta(k)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.map((r) => (
                      <tr key={r.enrollmentId} className="break-inside-avoid">
                        <td className={cn(cell, "num")}>{r.rollNo ?? ""}</td>
                        <th scope="row" className={cn(cell, "text-left font-medium whitespace-nowrap")}>{r.fullName}</th>
                        {r.marks.map((m, i) => (
                          <td key={sheet.days[i].iso} className={cn(cell, sheet.days[i].holiday && closed, m === "absent" && "bg-urgent/10 font-bold text-urgent", (m === "late" || m === "excused") && "font-semibold")}>
                            {m ? (
                              <>
                                <span aria-hidden>{short[m]}</span>
                                <span className="sr-only">{ta(m)}</span>
                              </>
                            ) : null}
                          </td>
                        ))}
                        <td className={cn(cell, "num font-semibold")}>{r.present + r.late}</td>
                        <td className={cn(cell, "num")}>{r.absent}</td>
                        <td className={cn(cell, "num")}>{r.late}</td>
                        <td className={cn(cell, "num")}>{r.excused}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="pt-2 text-sm">{t("legend", { absent: short.absent, late: short.late, excused: short.excused })}</p>
                {holidays ? <p className="num text-sm">{t("holidays", { list: holidays })}</p> : null}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
