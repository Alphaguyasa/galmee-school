import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { CashDaySheet } from "@/components/galmee/cash-day-sheet";
import { PrintButton } from "@/components/print-button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { cashDayStrings } from "@/lib/galmee/cash-day";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { formatBirr } from "@/lib/money";
import { payMethodKey } from "@/lib/pay-method";
import { addisToday } from "@/lib/school-year";
import { getCashDay } from "@/server/dal/cash-day";
import { listCashMoves } from "@/server/dal/cash-moves";
import { getSession } from "@/server/dal/session";

/** The fees taken in on one day, for handing the money over: owner and manager see everyone, staff only their own. */
export default async function CashDayPage({ searchParams }: { searchParams: Promise<{ day?: string | string[] }> }) {
  const today = addisToday();
  const { day: asked } = await searchParams;
  const day = typeof asked === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) && asked <= today ? asked : today;
  const [{ cash, names, mine }, moves, { tenant }, t, locale] = await Promise.all([
    getCashDay(day),
    listCashMoves(day, day),
    getSession(),
    getTranslations("fees"),
    getLocale() as Promise<Locale>,
  ]);
  const href = (d: string) => (d === today ? "/fees/cash" : `/fees/cash?day=${d}`);

  return (
    <div className="grid max-w-xl grid-cols-1 gap-3">
      <Link href="/fees" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("backToFees")}
      </Link>
      <CashDaySheet
        lang={locale}
        cash={cash}
        day={day}
        business={tenant.name}
        dayLabel={formatEthiopianDate(day, locale)}
        previousHref={href(shiftDay(day, -1))}
        nextHref={day === today ? null : href(shiftDay(day, 1))}
        mine={mine}
        names={names}
        moves={moves}
        movesHref="/money-out"
        methodName={(key) => t(payMethodKey(key))}
        birr={(n) => formatBirr(n, locale)}
        printButton={<PrintButton label={cashDayStrings(locale).print} />}
      />
    </div>
  );
}
