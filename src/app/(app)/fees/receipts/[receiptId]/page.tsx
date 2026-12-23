import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ReceiptPreview } from "@/components/galmee/receipt-preview";
import { CancelReceipt } from "@/components/cancel-receipt";
import { SendText } from "@/components/galmee/send-text";
import { PrintButton } from "@/components/print-button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { paidText } from "@/lib/parent-messages";
import { addisToday } from "@/lib/school-year";
import { getBillPhone, getInvoiceDiscount, getReceipt } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const METHOD_KEYS: Record<string, string> = {
  cash: "methodCash",
  telebirr: "methodTelebirr",
  cbe_birr: "methodCbe",
  bank: "methodBank",
  other: "methodOther",
};

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ receiptId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { receiptId } = await params;
  const isNew = (await searchParams).new === "1";
  if (!uuidParam.safeParse(receiptId).success) notFound();
  const [{ tenant, profile }, receipt, t, locale] = await Promise.all([
    getSession(),
    getReceipt(receiptId),
    getTranslations("fees"),
    getLocale() as Promise<Locale>,
  ]);
  if (!receipt) notFound();
  const office = profile.role === "owner" || profile.role === "manager";
  const [discount, phone] = await Promise.all([getInvoiceDiscount(receipt.invoiceId), getBillPhone(receipt.invoiceId)]);
  const what = `${receipt.description}, ${periodLabel(receipt.periodKey, locale, (n) => t("term", { n }))}`;

  const method = METHOD_KEYS[receipt.method] ? t(METHOD_KEYS[receipt.method]) : receipt.method;
  const paid = { label: `${t("receiptPaid")} (${method})`, amount: formatBirr(receipt.amount, locale) };
  const totals =
    receipt.remaining > 0
      ? [{ label: t("receiptOwedAfter"), amount: formatBirr(receipt.remaining, locale) }, paid]
      : [paid];

  return (
    <div className="grid max-w-md gap-4">
      {isNew ? (
        <p role="status" className="rounded-md bg-accent p-3 text-sm print:hidden">
          {t("paymentRecorded")}
        </p>
      ) : null}
      <h1 className="sr-only">{t("receiptNo", { no: receipt.receiptNo })}</h1>
      {receipt.cancelled ? (
        <p role="status" className="grid gap-0.5 rounded-md border-2 border-destructive p-3">
          <span className="font-bold text-destructive uppercase">{t("cancelled")}</span>
          <span className="text-sm break-words">
            {formatEthiopianDate(receipt.cancelled.at, locale)} · {receipt.cancelled.reason}
          </span>
        </p>
      ) : null}
      <ReceiptPreview
        className="mx-0 print:border-0 print:p-0"
        tenantName={tenant.name}
        title={t("receiptNo", { no: receipt.receiptNo })}
        dateLabel={formatEthiopianDate(receipt.createdAt, locale)}
        lines={[
          { name: `${t("student")}: ${receipt.fullName}`, qty: "", amount: "" },
          { name: `${t("classLabel")}: ${receipt.classLabel}`, qty: "", amount: "" },
          {
            name: what,
            qty: "",
            amount: formatBirr(receipt.amount, locale),
          },
          ...(discount
            ? [{ name: t("receiptDiscount", { name: discount.name || t("discountUnnamed") }), qty: "", amount: `−${formatBirr(discount.amount, locale)}` }]
            : []),
        ]}
        totals={totals}
        footer={t("receiptFooter")}
      />
      <PrintButton label={t("printReceipt")} />
      {receipt.cancelled ? null : (
        <SendText phone={phone} lang={locale} text={paidText(tenant.name, locale, addisToday(new Date(receipt.createdAt)), [{ ...receipt, what }], receipt.remaining)} />
      )}
      <Link
        href={`/fees/pay/${receipt.invoiceId}`}
        className="flex h-12 items-center justify-center text-sm text-primary print:hidden"
      >
        {t("backToInvoice")}
      </Link>
      {office && !receipt.cancelled ? <CancelReceipt receiptId={receiptId} receiptNo={receipt.receiptNo} amount={formatBirr(receipt.amount, locale)} /> : null}
    </div>
  );
}
