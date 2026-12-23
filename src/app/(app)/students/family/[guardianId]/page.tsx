import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { getFamilyStatement } from "@/server/dal/students";
import { getSession } from "@/server/dal/session";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { familyShareText } from "@/lib/family-share";
import { uuidParam } from "@/server/validation";

export default async function FamilyStatementPage({ params }: { params: Promise<{ guardianId: string }> }) {
  const { guardianId } = await params;
  if (!uuidParam.safeParse(guardianId).success) notFound();
  const [family, session, t, tf, tpay, locale] = await Promise.all([
    getFamilyStatement(guardianId, currentSchoolYear()),
    getSession(),
    getTranslations("family"),
    getTranslations("fees"),
    getTranslations("familyPay"),
    getLocale() as Promise<Locale>,
  ]);
  if (!family) notFound();
  const today = addisToday();
  const total = Math.round(family.children.reduce((s, c) => s + c.bills.reduce((x, b) => x + b.remaining, 0), 0) * 100) / 100;
  const period = (key: string) => periodLabel(key, locale, (n) => tf("term", { n }));

  return (
    <div className="grid max-w-2xl gap-4">
      <Link href={`/students/${family.children[0].studentId}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {family.children[0].fullName}
      </Link>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        {total > 0 ? (
          <Link href={`/fees/family/${guardianId}`} className={buttonVariants({ size: "lg" })}>
            {tpay("payNow")}
          </Link>
        ) : null}
        <PrintButton label={t("print")} />
        <ShareTextButton
          lang={locale}
          text={familyShareText({ lang: locale, school: session.tenant.name, guardian: family.guardianName, children: family.children })}
        />
      </div>
      <article className="grid gap-4 rounded-lg border bg-card p-4 print:border-0 print:p-0">
        <header className="grid gap-0.5 border-b pb-2">
          <p className="font-bold">{session.tenant.name}</p>
          <h1 className="text-lg font-bold">{t("title")}</h1>
          <p className="text-sm">{family.guardianName ?? t("noParent")}{family.guardianPhone ? ` · ${family.guardianPhone}` : ""}</p>
          <p className="text-xs text-muted-foreground">{t("asOf", { date: formatEthiopianDate(today, locale) })}</p>
        </header>
        {family.children.map((c) => (
          <section key={c.studentId} className="grid gap-1 break-inside-avoid">
            <h2 className="font-semibold">{c.fullName} <span className="font-normal text-muted-foreground">· {c.classLabel}</span></h2>
            {c.bills.length === 0 ? (
              <p className="text-sm text-money-in">{t("nothingOwed")}</p>
            ) : (
              <ul className="text-sm">
                {c.bills.map((b) => (
                  <li key={b.invoiceId} className="flex justify-between gap-2 border-b py-1 last:border-0">
                    <span className="min-w-0">
                      {b.description} · {period(b.periodKey)}
                      {b.dueDate && b.dueDate < today ? <span className="ml-1 font-semibold text-urgent">({t("overdue")})</span> : null}
                    </span>
                    <span className="num shrink-0">{formatBirr(b.remaining, locale)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="flex justify-between border-t pt-2 font-bold">
          <span>{t("total")}</span>
          <span className="num">{formatBirr(total, locale)}</span>
        </p>
        <p className="text-xs text-muted-foreground">{t("footer")}</p>
      </article>
    </div>
  );
}
