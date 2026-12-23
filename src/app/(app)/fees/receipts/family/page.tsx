import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ReceiptPreview } from "@/components/galmee/receipt-preview";
import { SendText } from "@/components/galmee/send-text";
import { PrintButton } from "@/components/print-button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { owedInAll, receiptIds } from "@/lib/family-payment";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { paidText } from "@/lib/parent-messages";
import { payMethodKey } from "@/lib/pay-method";
import { addisToday } from "@/lib/school-year";
import { getBillPhone, listReceipts } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";

/** One slip for a parent who paid several bills at once; every bill keeps its own receipt number. */
export default async function FamilyReceiptPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const ids = receiptIds(sp.ids);
  if (ids.length === 0) notFound();
  const [{ tenant }, receipts, t, tp, locale] = await Promise.all([
    getSession(),
    listReceipts(ids),
    getTranslations("fees"),
    getTranslations("familyPay"),
    getLocale() as Promise<Locale>,
  ]);
  if (receipts.length === 0) notFound();
  const good = receipts.filter((r) => !r.cancelled);
  const numbers = receipts.map((r) => r.receiptNo);
  const phone = good.length > 0 ? await getBillPhone(good[0].invoiceId) : null;
  const methods = [...new Set(good.map((r) => t(payMethodKey(r.method))))].join(", ");
  const period = (key: string) => periodLabel(key, locale, (n) => t("term", { n }));

  return (
    <div className="grid max-w-md gap-4">
      {sp.new === "1" ? (
        <p role="status" className="rounded-md bg-accent p-3 text-sm print:hidden">
          {t("paymentRecorded")}
        </p>
      ) : null}
      <h1 className="sr-only">{tp("receiptTitle")}</h1>
      <ReceiptPreview
        className="mx-0 print:border-0 print:p-0"
        tenantName={tenant.name}
        title={tp("receiptTitle")}
        dateLabel={formatEthiopianDate(receipts[0].createdAt, locale)}
        details={[tp("receiptNumbers", { numbers: numbers.join(", ") })]}
        lines={receipts.map((r) => ({
          name: `${r.fullName}, ${r.classLabel}: ${r.description}, ${period(r.periodKey)}${r.cancelled ? ` (${t("cancelled")})` : ""}`,
          qty: "",
          amount: formatBirr(r.cancelled ? 0 : r.amount, locale),
        }))}
        totals={[{ label: methods ? `${t("receiptPaid")} (${methods})` : t("receiptPaid"), amount: formatBirr(owedInAll(good.map((r) => ({ remaining: r.amount }))), locale) }]}
        footer={t("receiptFooter")}
      />
      <PrintButton label={t("printReceipt")} />
      {good.length > 0 ? (
        <SendText
          phone={phone}
          lang={locale}
          text={paidText(tenant.name, locale, addisToday(new Date(good[0].createdAt)), good.map((r) => ({ ...r, what: `${r.description}, ${period(r.periodKey)}` })))}
        />
      ) : null}
      <nav aria-label={tp("each")} className="grid gap-1 print:hidden">
        {receipts.map((r) => (
          <Link key={r.receiptId} href={`/fees/receipts/${r.receiptId}`} prefetch={false} className="flex min-h-11 items-center text-sm text-primary underline underline-offset-4">
            {t("receiptNo", { no: r.receiptNo })} · {r.fullName}
          </Link>
        ))}
      </nav>
    </div>
  );
}
