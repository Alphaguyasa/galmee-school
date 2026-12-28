import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BadgePercent, Banknote, ChartColumn, History, ListChecks, MessageSquareText, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { GenerateInvoicesForm } from "@/components/fee-forms";
import { FeeStatusMark } from "@/components/fee-status";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { currentPeriodKey, periodLabel, periodOptions } from "@/lib/fee-period";
import { cashDayStrings } from "@/lib/galmee/cash-day";
import { formatBirr, sumMoney } from "@/lib/money";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { listUnpaidByClass } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { feesQuerySchema } from "@/server/validation";

export default async function FeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = feesQuerySchema.parse(await searchParams);
  const year = currentSchoolYear();
  const [{ profile }, allRows, t, tpm, locale] = await Promise.all([
    getSession(),
    listUnpaidByClass(year),
    getTranslations("fees"),
    getTranslations("parentMessages"),
    getLocale() as Promise<Locale>,
  ]);
  const canManage = profile.role !== "staff";
  const term = (n: number) => t("term", { n });
  const period = query.period ?? currentPeriodKey();
  const periods = [...new Set([currentPeriodKey(), ...allRows.map((r) => r.periodKey)])].sort();
  const rows = allRows.filter((r) => r.periodKey === period);
  const owed = sumMoney(rows.map((r) => r.owed));
  const unpaid = rows.reduce((n, r) => n + r.unpaidStudents, 0);
  const students = rows.reduce((n, r) => n + r.students, 0);

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        {canManage ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Link href="/fees/collections" className={buttonVariants({ variant: "outline" })}>
              <Banknote aria-hidden />
              {t("collectionsTitle")}
            </Link>
            <Link href="/fees/reports" className={buttonVariants({ variant: "outline" })}>
              <ChartColumn aria-hidden />
              {t("reportsTitle")}
            </Link>
            <Link href="/fees/forecast" className={buttonVariants({ variant: "outline" })}>
              <TrendingUp aria-hidden />
              {t("forecastLink")}
            </Link>
            <Link href="/fees/discounts" className={buttonVariants({ variant: "outline" })}>
              <BadgePercent aria-hidden />
              {t("discountsLink")}
            </Link>
            <Link href="/fees/opening" className={buttonVariants({ variant: "outline" })}>
              <History aria-hidden />
              {t("openingLink")}
            </Link>
            <Link href="/fees/plans" className={buttonVariants({ variant: "outline" })}>
              <ListChecks aria-hidden />
              {t("plans")}
            </Link>
          </div>
        ) : null}
      </div>

      <Link href="/fees/cash" prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
        <Wallet aria-hidden />
        {canManage ? cashDayStrings(locale).link : cashDayStrings(locale).linkMine}
      </Link>

      {query.generated !== undefined ? (
        <p role="status" className="rounded-md bg-accent p-3 text-sm">
          {t("generatedResult", { count: query.generated })}
        </p>
      ) : null}

      <nav aria-label={t("period")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {periods.map((p) => (
          <Link
            key={p}
            href={`/fees?period=${p}`}
            aria-current={p === period ? "page" : undefined}
            className={cn(
              "flex h-12 shrink-0 items-center rounded-md border px-4 text-sm",
              p === period ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            {periodLabel(p, locale, term)}
          </Link>
        ))}
      </nav>

      {rows.length > 0 ? (
        <>
          <MoneySummaryCard
            tone={owed > 0 ? "owed" : "in"}
            label={t("owedLabel")}
            figure={formatBirr(owed, locale)}
            sub={t("unpaidSummary", { unpaid, students })}
            className="border-l-4 border-margin"
          />
          {owed > 0 ? (
            <Link href="/parents/messages?about=fees" prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
              <MessageSquareText aria-hidden />
              {tpm("feesLink")}
            </Link>
          ) : null}
          <ListSheet>
            {rows.map((r) => (
              <ListRow
                key={r.classId}
                href={`/fees/class/${r.classId}?period=${period}`}
                mark={<FeeStatusMark status={r.unpaidStudents === 0 ? "paid" : "unpaid"} />}
                title={r.classLabel}
                sub={
                  <span className="num">
                    {r.unpaidStudents === 0 ? t("allPaid") : t("classUnpaid", { count: r.unpaidStudents, students: r.students })}
                  </span>
                }
                right={r.owed > 0 ? <span className="num font-semibold text-owed">{formatBirr(r.owed, locale)}</span> : null}
              />
            ))}
          </ListSheet>
        </>
      ) : (
        <EmptyState
          icon={ReceiptText}
          message={t("noInvoices", { period: periodLabel(period, locale, term) })}
          action={canManage ? <p className="text-sm text-muted-foreground">{t("emptyAction")}</p> : undefined}
        />
      )}

      {canManage ? (
        <section className="border-t pt-4">
          <GenerateInvoicesForm
            today={addisToday()}
            options={periodOptions(year, locale, term)}
            defaultValue={period.includes("T") ? `term:${period}` : period.length === 4 ? `annual:${period}` : `monthly:${period}`}
          />
          <p className="mt-2 text-sm text-muted-foreground">{t("generateHint")}</p>
        </section>
      ) : null}
    </div>
  );
}
