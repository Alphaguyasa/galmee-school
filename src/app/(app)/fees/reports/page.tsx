import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { FeeReportsView } from "@/components/fee-reports-view";
import type { Locale } from "@/i18n/config";
import { addisToday } from "@/lib/school-year";
import { canCancelReceipts } from "@/server/dal/cancellations";
import { getSession } from "@/server/dal/session";

/** Fees collected and fees due by Ethiopian period, term or school year, with CSV. Owner and manager only. */
export default async function FeeReportsPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/fees");
  const [locale, t] = await Promise.all([getLocale() as Promise<Locale>, getTranslations("fees")]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Link href="/fees" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("backToFees")}
      </Link>
      <h1 className="text-[1.5625rem] leading-tight font-bold">{t("reportsTitle")}</h1>
      <FeeReportsView lang={locale} today={addisToday()} hasCancellations={await canCancelReceipts()} />
    </div>
  );
}
