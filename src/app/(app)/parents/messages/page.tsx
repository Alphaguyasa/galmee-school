import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, MessageSquareText } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import type { Locale } from "@/i18n/config";
import { attendanceBoard, isSchoolDay } from "@/lib/attendance-board";
import type { PhoneMessageGroup } from "@/lib/galmee/phone-messages";
import { formatBirr } from "@/lib/money";
import { absentMessages, feeMessages, MESSAGE_LANGS, resultMessages } from "@/lib/parent-messages";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { listOpenBillsWithParent } from "@/server/dal/fees";
import { listClassTermRanks } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { attendanceSince, attendanceToday, listClasses, listRegister } from "@/server/dal/students";
import { marksQuerySchema } from "@/server/validation";

const ABOUT = ["absent", "fees", "results"] as const;
const LANG_NAMES = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" } as const;
const chip = (on: boolean) => cn("inline-flex min-h-12 items-center rounded-md border px-3 text-sm", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card");

/** Written and ready, sent from the school's own phone one tap at a time: children who are not here today, fees still to pay, and the results of a class. */
export default async function ParentMessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, { tenant, userId }, t, tm, locale] = await Promise.all([searchParams, getSession(), getTranslations("parentMessages"), getTranslations("marks"), getLocale() as Promise<Locale>]);
  const about = ABOUT.find((a) => a === sp.about) ?? "absent";
  const lang = MESSAGE_LANGS.find((l) => l === sp.lang) ?? locale;
  const today = addisToday();
  const year = currentSchoolYear();
  const query = marksQuerySchema.parse(sp);
  const term = query.term ?? 1;
  const classes = about === "fees" ? [] : await listClasses();
  const selected = classes.find((c) => c.id === query.class) ?? classes[0];
  const href = (p: { about?: string; lang?: string; class?: string; term?: number }) => {
    const to = p.about ?? about;
    const more = to === "results" && selected ? `&class=${p.class ?? selected.id}&term=${p.term ?? term}` : "";
    return `/parents/messages?about=${to}&lang=${p.lang ?? lang}${more}`;
  };

  let groups: PhoneMessageGroup[];
  let notTaken = false;
  let capped = false;
  let withoutMarks = 0;
  if (about === "absent") {
    const [{ marks, students }, board] = await Promise.all([attendanceSince(year, today), attendanceToday(year, today)]);
    const absent = marks
      .filter((m) => m.day === today && m.status === "absent")
      .map((m) => students.get(m.enrollmentId)!)
      .sort((a, b) => a.classLabel.localeCompare(b.classLabel, "en", { numeric: true }) || a.fullName.localeCompare(b.fullName));
    groups = [{ title: t("absent"), rows: absentMessages(tenant.name, lang, today, absent) }];
    notTaken = isSchoolDay(today) && attendanceBoard(classes, board.enrolled, board.marked).some((r) => r.state !== "done");
  } else if (about === "results") {
    const [register, ranks] = selected ? await Promise.all([listRegister({ year, classId: selected.id }), listClassTermRanks(selected.id, year, term)]) : [[], {}];
    const results = register.flatMap((r) => (ranks[r.enrollmentId] ? [{ ...r, ...ranks[r.enrollmentId] }] : []));
    withoutMarks = register.length - results.length;
    groups = [{ title: selected ? `${selected.grade} ${selected.section} · ${tm("termN", { n: term })}` : "", rows: resultMessages(tenant.name, lang, year, term, results) }];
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
          <Link key={a} href={href({ about: a })} replace prefetch={false} aria-current={a === about ? "page" : undefined} className={chip(a === about)}>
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
            <Link key={l} href={href({ lang: l })} replace prefetch={false} lang={l} aria-current={l === lang ? "true" : undefined} className={chip(l === lang)}>
              {LANG_NAMES[l]}
            </Link>
          ))}
        </span>
      </nav>
      {about === "results" && selected ? (
        <>
          <nav aria-label={tm("classes")} className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <Link key={c.id} href={href({ class: c.id })} replace prefetch={false} aria-current={c.id === selected.id ? "page" : undefined} className={chip(c.id === selected.id)}>
                {c.grade} {c.section}
              </Link>
            ))}
          </nav>
          <nav aria-label={tm("term")} className="flex flex-wrap gap-2">
            {[1, 2, 3, 4].map((n) => (
              <Link key={n} href={href({ term: n })} replace prefetch={false} aria-current={n === term ? "page" : undefined} className={chip(n === term)}>
                {tm("termN", { n })}
              </Link>
            ))}
          </nav>
        </>
      ) : null}
      <p className="text-muted-foreground">{t(`${about}Intro`)}</p>
      {withoutMarks > 0 && groups.length > 0 ? <p className="num text-sm font-semibold text-warn">{tm("notifyNoMarks", { count: withoutMarks })}</p> : null}
      {notTaken ? <p className="text-sm font-semibold text-warn">{t("notTaken")}</p> : null}
      {groups.length === 0 ? (
        <EmptyState icon={MessageSquareText} message={t(about === "absent" ? "noAbsent" : about === "fees" ? "noFees" : "noResults")} />
      ) : (
        <PhoneMessages groups={groups} scope={`school:${tenant.id}:${userId}`} today={today} lang={locale} />
      )}
      {capped ? <p className="text-sm text-muted-foreground">{t("capped")}</p> : null}
    </div>
  );
}
