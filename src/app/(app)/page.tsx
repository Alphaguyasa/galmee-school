import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarClock, CalendarDays, ChevronRight, CircleAlert, Download, Send, Users } from "lucide-react";
import { DemoReset } from "@/components/demo-reset";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { attendanceBoard, holidayOn, isSchoolDay, pastCheckTime } from "@/lib/attendance-board";
import { canResetDemo } from "@/lib/demo";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { currentPeriodKey } from "@/lib/fee-period";
import { formatBirr, sumMoney } from "@/lib/money";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { listUnpaidByClass } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { attendanceToday, listClasses, registerCounts } from "@/server/dal/students";
import { listLessonTimes, listSlots } from "@/server/dal/timetable";
import { HOLIDAY_NAMES } from "@/lib/galmee/holidays";
import { listSubjects } from "@/server/dal/marks";
import { MyLessonsToday } from "@/components/my-lessons-today";
import { cn } from "@/lib/utils";
import { ThemeSetting } from "@/components/galmee/theme-setting";

const minuteNow = () => Math.floor(Date.now() / 60_000);

export default async function HomePage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const year = currentSchoolYear();
  const [{ profile, tenant }, counts, unpaidRows, own, t, tTime, tCommon, tExport, locale] = await Promise.all([
    getSession(),
    registerCounts(year),
    listUnpaidByClass(year),
    getSession().then(({ userId }) => listSlots(userId)),
    getTranslations("home"),
    getTranslations("timetable"),
    getTranslations("common"),
    getTranslations("export"),
    getLocale() as Promise<Locale>,
  ]);
  const tTelegram = await getTranslations("telegram");
  // A teacher's own lessons; hours and names are read only when there are any.
  const [times, subjects, ownClasses] = own.length > 0 ? await Promise.all([listLessonTimes(), listSubjects(), listClasses()]) : [[], [], []];
  const demo = canResetDemo(tenant.name, profile.role);
  const tDemo = demo ? await getTranslations("demo") : null;
  const demoDone = demo && (await searchParams).demo === "reset";

  // Director's morning check: classes that have not taken attendance yet (school days only).
  const today = addisToday();
  const holiday = holidayOn(today);
  const showBoard = profile.role !== "staff" && isSchoolDay(today) && counts.students > 0;
  const [classes, attendance, tBoard] = showBoard
    ? await Promise.all([listClasses(), attendanceToday(year, today), getTranslations("attendanceBoard")])
    : [[], { enrolled: [], marked: [] }, null];
  const board = attendanceBoard(classes, attendance.enrolled, attendance.marked);
  const notDone = board.filter((r) => r.state !== "done");
  const late = pastCheckTime();

  const thisMonth = unpaidRows.filter((r) => r.periodKey === currentPeriodKey());
  const unpaid = thisMonth.reduce((n, r) => n + r.unpaidStudents, 0);
  const owed = sumMoney(thisMonth.map((r) => r.owed));

  const rows = [
    {
      label: thisMonth.length > 0 ? t("unpaidThisMonth", { owed: formatBirr(owed, locale) }) : t("noInvoicesThisMonth"),
      value: thisMonth.length > 0 ? unpaid : "-",
      href: "/fees",
    },
    { label: t("studentsThisYear"), value: counts.students, href: "/students" },
    { label: t("classes"), value: counts.classes, href: "/students" },
  ];

  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t("welcome", { name: profile.fullName })}</h1>
        <p className="flex items-center gap-2 text-muted-foreground">
          <CalendarDays className="size-4" aria-hidden />
          <span className="num">
            {tCommon("today")}: {formatEthiopianDate(new Date(), locale)}
          </span>
        </p>
        {holiday ? <p role="note">{t("holiday", { name: HOLIDAY_NAMES[holiday][locale] })}</p> : null}
      </div>
      {own.length > 0 ? (
        <MyLessonsToday
          own={own}
          times={times}
          classNames={Object.fromEntries(ownClasses.map((c) => [c.id, `${c.grade} ${c.section}`]))}
          subjectNames={Object.fromEntries(subjects.map((s) => [s.id, s.name]))}
          madeAt={minuteNow()}
        />
      ) : null}
      <ul className="border-t">
        {rows.map((row) => (
          <li key={row.label} className="border-b">
            <Link href={row.href} className="grid min-h-16 grid-cols-[4rem_1fr_auto] items-stretch hover:bg-accent/60">
              <span className="num flex items-center justify-center border-r-2 border-margin text-xl font-bold">
                {row.value}
              </span>
              <span className="flex items-center pl-3">{row.label}</span>
              <span className="flex items-center pr-2 text-muted-foreground">
                <ChevronRight className="size-5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {counts.classes === 0 && profile.role !== "staff" ? <p>{t("startHint")}</p> : null}
      {tBoard && board.length > 0 ? (
        <section aria-labelledby="attendance-today" className="grid gap-2 md:max-w-md">
          <h2 id="attendance-today" className="text-lg font-bold">
            {tBoard("title")}
          </h2>
          <p className="num text-sm">
            {notDone.length === 0
              ? tBoard("allDone", { count: board.length })
              : tBoard("checked", { done: board.length - notDone.length, total: board.length })}
          </p>
          {notDone.length > 0 ? (
            <>
              {late ? (
                <p role="status" className="flex items-start gap-2 text-sm font-semibold text-destructive">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {tBoard("late")}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">{tBoard("early")}</p>
              )}
              <ul className="border-t">
                {notDone.map((r) => (
                  <li key={r.id} className="border-b">
                    <Link
                      href={`/attendance?class=${r.id}`}
                      className="grid min-h-12 grid-cols-[1fr_auto_auto] items-center gap-2 pl-1 hover:bg-accent/60"
                    >
                      <span className="font-semibold">
                        {r.grade} {r.section}
                      </span>
                      <span className="num text-sm text-muted-foreground">
                        {r.state === "open" ? tBoard("notTaken") : tBoard("partly", { marked: r.marked, size: r.size })}
                      </span>
                      <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}
      <Link href="/timetable" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <CalendarClock className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{tTime("link")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      {profile.role === "owner" || profile.role === "manager" ? (
        <Link
          href="/staff"
          className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md"
        >
          <Users className="size-5 text-muted-foreground" aria-hidden />
          <span className="flex-1">{t("staffLink")}</span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}
      {profile.role === "owner" || profile.role === "manager" ? (
        <Link href="/telegram" prefetch={false} className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
          <Send className="size-5 text-muted-foreground" aria-hidden />
          <span className="flex-1">{tTelegram("link")}</span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}
      {profile.role === "owner" ? (
        <section aria-labelledby="export-all" className="grid gap-2 border-t pt-5 md:max-w-md">
          <h2 id="export-all" className="text-lg font-bold">
            {tExport("title")}
          </h2>
          <p className="text-sm text-muted-foreground">{tExport("hint")}</p>
          <a href="/export" download className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start")}>
            <Download className="size-4" aria-hidden />
            {tExport("button")}
          </a>
        </section>
      ) : null}
      {demo ? (
        <div className="grid gap-3 md:max-w-md">
          {demoDone && tDemo ? (
            <p role="status" className="rounded-md border bg-card p-3">
              {tDemo("done")}
            </p>
          ) : null}
          <DemoReset />
        </div>
      ) : null}
      {/* On a phone the header has no room: the screen theme sits at the end of home (the side bar has it on wide screens). */}
      <ThemeSetting className="md:hidden" />
    </div>
  );
}
