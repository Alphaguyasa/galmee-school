import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Phone } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { feeForecast } from "@/lib/fee-forecast";
import { formatBirr } from "@/lib/money";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { getForecastInputs } from "@/server/dal/forecast";
import { getSession } from "@/server/dal/session";

/**
 * Fee forecast: expected vs paid this week, the next four weeks, and the families that may need a reminder.
 * Owner and manager only: the family tiers are never shown to teachers or staff, never printed or sent.
 */
export default async function FeeForecastPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/fees");
  const [locale, t] = await Promise.all([getLocale() as Promise<Locale>, getTranslations("forecast")]);
  const today = addisToday();
  const { invoices, receipts } = await getForecastInputs(currentSchoolYear());
  const f = feeForecast(invoices, receipts, today);
  const money = (n: number) => formatBirr(n, locale);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Link href="/fees" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>

      {!f ? (
        <p role="status" className="rounded-md border bg-card p-3">
          {t("notEnough")}
        </p>
      ) : (
        <>
          <section aria-labelledby="week-title" className="grid gap-3 rounded-md border bg-card p-4">
            <h2 id="week-title" className="font-bold">
              {t("thisWeek", { date: formatEthiopianDate(f.weekStart, locale) })}
            </h2>
            <dl className="grid grid-cols-2 gap-3">
              <div className="grid gap-1">
                <dt className="text-sm text-muted-foreground">{t("expected")}</dt>
                <dd className="num text-xl font-bold break-words">{money(f.thisWeek.expected)}</dd>
              </div>
              <div className="grid gap-1">
                <dt className="text-sm text-muted-foreground">{t("paid")}</dt>
                <dd className="num text-xl font-bold break-words">{money(f.thisWeek.paid)}</dd>
              </div>
            </dl>
            <p className="text-sm">
              {t("sentence", { expected: money(f.thisWeek.expected), paid: money(f.thisWeek.paid), count: f.reminders.length })}
            </p>
          </section>

          <section aria-labelledby="next-title" className="grid gap-2">
            <h2 id="next-title" className="font-bold">
              {t("nextWeeks")}
            </h2>
            <table className="w-full text-sm">
              <caption className="sr-only">{t("nextWeeks")}</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 font-normal">
                    {t("weekOf")}
                  </th>
                  <th scope="col" className="py-2 text-right font-normal">
                    {t("expected")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {f.nextWeeks.map((w) => (
                  <tr key={w.weekStart} className="border-b">
                    <td className="py-2">{formatEthiopianDate(w.weekStart, locale)}</td>
                    <td className="num py-2 text-right">{money(w.expected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-labelledby="remind-title" className="grid gap-2">
            <h2 id="remind-title" className="font-bold">
              {t("remindTitle", { count: f.reminders.length })}
            </h2>
            <p className="text-sm text-muted-foreground">{t("remindWhy")}</p>
            {f.reminders.length === 0 ? (
              <p className="rounded-md border bg-card p-3 text-sm">{t("remindNone")}</p>
            ) : (
              <ul className="divide-y rounded-md border bg-card">
                {f.reminders.slice(0, 50).map((r) => (
                  <li key={r.family} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="grid min-w-0">
                      <span className="font-semibold break-words">{r.name}</span>
                      <span className="text-sm text-muted-foreground">{t("children", { count: r.children })}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="num">{money(r.owed)}</span>
                      {r.phone ? (
                        <a
                          href={`tel:${r.phone}`}
                          className="inline-flex size-12 items-center justify-center rounded-md border text-primary"
                          aria-label={t("call", { name: r.name })}
                        >
                          <Phone className="size-5" aria-hidden />
                        </a>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-sm text-muted-foreground">
            {t("how", { basis: f.basis, onTime: f.tiers.on_time, usual: f.tiers.usual, reminder: f.tiers.reminder, fresh: f.tiers.new })}
          </p>
        </>
      )}
    </div>
  );
}
