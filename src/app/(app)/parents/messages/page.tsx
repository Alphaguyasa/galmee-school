import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, MessageSquareText } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import type { Locale } from "@/i18n/config";
import { attendanceBoard, isSchoolDay } from "@/lib/attendance-board";
import type { PhoneMessageGroup } from "@/lib/galmee/phone-messages";
import { formatBirr } from "@/lib/money";
import { absentMessages, feeMessages, MESSAGE_LANGS } from "@/lib/parent-messages";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { listOpenBillsWithParent } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { attendanceSince, attendanceToday, listClasses } from "@/server/dal/students";

const ABOUT = ["absent", "fees"] as const;
const LANG_NAMES = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" } as const;
const chip = (on: boolean) => cn("inline-flex min-h-12 items-center rounded-md border px-3 text-sm", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card");

/** Written and ready, sent from the school's own phone one tap at a time: children who are not here today, and fees still to pay. */
export default async function ParentMessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, { tenant, userId }, t, locale] = await Promise.all([searchParams, getSession(), getTranslations("parentMessages"), getLocale() as Promise<Locale>]);
  const about = ABOUT.find((a) => a === sp.about) ?? "absent";
  const lang = MESSAGE_LANGS.find((l) => l === sp.lang) ?? locale;
  const today = addisToday();
  const year = currentSchoolYear();

  let groups: PhoneMessageGroup[];
  let notTaken = false;
  let capped = false;
  if (about === "absent") {
    const [{ marks, students }, classes, board] = await Promise.all([attendanceSince(year, today), listClasses(), attendanceToday(year, today)]);
    const absent = marks
      .filter((m) => m.day === today && m.status === "absent")
      .map((m) => students.get(m.enrollmentId)!)
      .sort((a, b) => a.classLabel.localeCompare(b.classLabel, "en", { numeric: true }) || a.fullName.localeCompare(b.fullName));
    groups = [{ title: t("absent"), rows: absentMessages(tenant.name, lang, today, absent) }];
    notTaken = isSchoolDay(today) && attendanceBoard(classes, board.enrolled, board.marked).some((r) => r.state !== "done");
  } else {
    const open = await listOpenBillsWithParent(year);
    capped = open.capped;
    const all = feeMessages(tenant.name, lang, today, open.bills, (total, who) => t("feeDetail", { amount: formatBirr(total, locale), who }));
    groups = [
      { title: t("late"), rows: all.filter((m) => m.late) },
      { title: t("open"), rows: all.filter((m) => !m.late) },
    ];
  }
  groups = groups.filter((g) => g.rows.length > 0);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <Link href="/" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <nav aria-label={t("about")} className="flex flex-wrap gap-2">
        {ABOUT.map((a) => (
          <Link key={a} href={`/parents/messages?about=${a}&lang=${lang}`} replace prefetch={false} aria-current={a === about ? "page" : undefined} className={chip(a === about)}>
            {t(a)}
          </Link>
        ))}
      </nav>
      <nav aria-label={t("language")} className="grid gap-1">
        <span className="text-sm text-muted-foreground" aria-hidden>
          {t("language")}
        </span>
        <span className="flex flex-wrap gap-2">
          {MESSAGE_LANGS.map((l) => (
            <Link key={l} href={`/parents/messages?about=${about}&lang=${l}`} replace prefetch={false} lang={l} aria-current={l === lang ? "true" : undefined} className={chip(l === lang)}>
              {LANG_NAMES[l]}
            </Link>
          ))}
        </span>
      </nav>
      <p className="text-muted-foreground">{t(about === "absent" ? "absentIntro" : "feesIntro")}</p>
      {notTaken ? <p className="text-sm font-semibold text-warn">{t("notTaken")}</p> : null}
      {groups.length === 0 ? (
        <EmptyState icon={MessageSquareText} message={t(about === "absent" ? "noAbsent" : "noFees")} />
      ) : (
        <PhoneMessages groups={groups} scope={`school:${tenant.id}:${userId}`} today={today} lang={locale} />
      )}
      {capped ? <p className="text-sm text-muted-foreground">{t("capped")}</p> : null}
    </div>
  );
}
