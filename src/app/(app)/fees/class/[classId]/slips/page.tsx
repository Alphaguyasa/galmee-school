import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { periodLabel } from "@/lib/fee-period";
import { feeSlips } from "@/lib/fee-slips";
import { formatBirr } from "@/lib/money";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { listClassUnpaid } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";
import { feesQuerySchema, uuidParam } from "@/server/validation";

/** Paper notes about unpaid fees, one per student, to cut apart and send home. */
export default async function FeeSlipsPage({ params, searchParams }: { params: Promise<{ classId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { classId } = await params;
  if (!uuidParam.safeParse(classId).success) notFound();
  const period = feesQuerySchema.parse(await searchParams).period;
  const [session, classes, bills, t, tf, locale] = await Promise.all([
    getSession(),
    listClasses(),
    listClassUnpaid(classId, currentSchoolYear()),
    getTranslations("feeSlips"),
    getTranslations("fees"),
    getLocale() as Promise<Locale>,
  ]);
  const klass = classes.find((c) => c.id === classId);
  if (!klass) notFound();
  const slips = feeSlips(bills);
  const label = `${klass.grade} ${klass.section}`;
  const today = formatEthiopianDate(addisToday(), locale);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4 print:block">
      <Link href={`/fees/class/${classId}${period ? `?period=${period}` : ""}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1 print:hidden">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {slips.length === 0 ? (
        <p>{t("none")}</p>
      ) : (
        <>
          <PrintButton label={t("print")} />
          <div className="grid gap-4 print:block">
            {slips.map((s) => (
              <article key={s.studentId} className="grid gap-2 rounded-lg border bg-card p-4 break-inside-avoid print:rounded-none print:border-0 print:border-b print:border-dashed print:border-foreground print:px-0 print:py-5">
                <header className="flex flex-wrap justify-between gap-x-4">
                  <p className="font-bold">{session.tenant.name}</p>
                  <p className="num text-sm">{today}</p>
                </header>
                <h2 className="font-semibold break-words">
                  {s.guardianName ? t("toNamed", { guardian: s.guardianName, name: s.fullName }) : t("to", { name: s.fullName })} · {label}
                </h2>
                <p>{t("body")}</p>
                <dl className="num">
                  {s.bills.map((b) => (
                    <div key={b.key} className="flex justify-between gap-3 border-b py-1">
                      <dt>
                        {b.description} · {periodLabel(b.periodKey, locale, (n) => tf("term", { n }))}
                      </dt>
                      <dd className="shrink-0">{formatBirr(b.remaining, locale)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 py-1 font-bold">
                    <dt>{t("total")}</dt>
                    <dd className="shrink-0">{formatBirr(s.total, locale)}</dd>
                  </div>
                </dl>
                <p className="text-sm">{t("thanks")}</p>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
