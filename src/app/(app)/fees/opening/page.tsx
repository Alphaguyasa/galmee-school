import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { OpeningBalanceForm } from "@/components/opening-balance-form";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { openingRows } from "@/lib/opening-balance";
import { currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { listOpeningEntries } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";
import { openingQuerySchema } from "@/server/validation";

/** Owner/manager: enter each student's balance from the old notebook, class by class. */
export default async function OpeningBalancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { class: wanted } = openingQuerySchema.parse(await searchParams);
  const [{ profile }, classes, t, locale] = await Promise.all([
    getSession(),
    listClasses(),
    getTranslations("opening"),
    getLocale() as Promise<Locale>,
  ]);
  if (profile.role === "staff") notFound();
  const year = currentSchoolYear();
  const classId = classes.some((c) => c.id === wanted) ? wanted : classes[0]?.id;
  const students = classId ? await listRegister({ year, classId }) : [];
  const entries = await listOpeningEntries(
    students.map((s) => s.enrollmentId),
    year,
  );
  const view = openingRows(
    students.map((s) => ({ enrollmentId: s.enrollmentId, rollNo: s.rollNo, fullName: s.fullName })),
    entries,
  );

  return (
    <div className="grid max-w-2xl gap-4">
      <Link href="/fees" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>

      {classes.length === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noClasses")}</p>
      ) : (
        <>
          <nav aria-label={t("chooseClass")} className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <Link
                key={c.id}
                href={`/fees/opening?class=${c.id}`}
                aria-current={c.id === classId ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-md border px-3 text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                  c.id === classId ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-muted",
                )}
              >
                {c.grade} {c.section}
              </Link>
            ))}
          </nav>

          {view.rows.length === 0 ? (
            <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noStudents")}</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 rounded-md border bg-card p-3 sm:grid-cols-3">
                <div className="grid gap-0.5">
                  <dt className="text-xs text-muted-foreground">{t("chooseClass")}</dt>
                  <dd className="num font-semibold">{t("summary", { entered: view.enteredCount, total: view.rows.length })}</dd>
                </div>
                <div className="grid gap-0.5">
                  <dt className="text-xs text-muted-foreground">{t("totalEntered")}</dt>
                  <dd className="num font-semibold">{formatBirr(view.totalEntered, locale)}</dd>
                </div>
                <div className="grid gap-0.5">
                  <dt className="text-xs text-muted-foreground">{t("stillOwed")}</dt>
                  <dd className="num font-semibold">{formatBirr(view.stillOwed, locale)}</dd>
                </div>
              </dl>
              <p className="text-sm text-muted-foreground">{t("onceHint")}</p>
              <ul className="grid gap-3 border-t pt-3">
                {view.rows.map((r) => (
                  <li key={r.enrollmentId} className="grid gap-2 border-b pb-3">
                    <p className="flex items-baseline gap-2 font-semibold">
                      <span className="num w-7 shrink-0 text-right text-sm text-muted-foreground">{r.rollNo ?? ""}</span>
                      <span className="min-w-0 break-words">{r.fullName}</span>
                    </p>
                    {r.entered ? (
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-9 text-sm">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                          <CircleCheck className="size-4" aria-hidden />
                          {t("entered")}
                        </span>
                        <span className="num">{formatBirr(r.entered.amount, locale)}</span>
                        <span className="num text-muted-foreground">
                          {r.entered.remaining > 0 ? t("remaining", { amount: formatBirr(r.entered.remaining, locale) }) : t("paidOff")}
                        </span>
                      </p>
                    ) : (
                      <div className="pl-9">
                        <OpeningBalanceForm enrollmentId={r.enrollmentId} studentName={r.fullName} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
