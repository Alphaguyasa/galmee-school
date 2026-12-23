import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Ban, CircleCheck, Printer } from "lucide-react";
import { PaymentForm } from "@/components/fee-forms";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { getBillGuardian, getInvoice, getInvoiceDiscount, listInvoiceReceipts } from "@/server/dal/fees";
import { cn } from "@/lib/utils";
import { canChangeBills, listBillChanges } from "@/server/dal/bill-changes";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export default async function PayFeePage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  if (!uuidParam.safeParse(invoiceId).success) notFound();
  const [invoice, receipts, discount, changes, mayChange, guardianId, { profile }, t, tp, locale] = await Promise.all([
    getInvoice(invoiceId),
    listInvoiceReceipts(invoiceId),
    getInvoiceDiscount(invoiceId),
    listBillChanges(invoiceId),
    canChangeBills(),
    getBillGuardian(invoiceId),
    getSession(),
    getTranslations("fees"),
    getTranslations("familyPay"),
    getLocale() as Promise<Locale>,
  ]);
  if (!invoice) notFound();
  const paid = invoice.status === "paid";
  const cancelled = paid && changes[0]?.cancelled === true;

  return (
    <div className="grid max-w-md gap-4">
      <Link
        href={`/fees/class/${invoice.classId}?period=${invoice.periodKey}`}
        className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {invoice.classLabel}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{invoice.fullName}</h1>
        <p className="text-muted-foreground">
          {invoice.description} · {periodLabel(invoice.periodKey, locale, (n) => t("term", { n }))}
        </p>
        {discount ? (
          <p className="text-sm">
            {t("receiptDiscount", { name: discount.name || t("discountUnnamed") })}{" "}
            <span className="num">−{formatBirr(discount.amount, locale)}</span>
          </p>
        ) : null}
      </div>
      {cancelled ? (
        <StatusBadge tone="neutral" icon={Ban} className="justify-self-start">
          {t("billCancelled")}
          {invoice.amount > 0 ? <span className="num"> · {t("billPaidBefore", { amount: formatBirr(invoice.amount, locale) })}</span> : null}
        </StatusBadge>
      ) : paid ? (
        <StatusBadge tone="ok" icon={CircleCheck} className="justify-self-start">
          {t("statusPaid")} · <span className="num">{formatBirr(invoice.amount, locale)}</span>
        </StatusBadge>
      ) : (
        <>
          <div className="grid gap-1 border-l-2 border-margin py-1 pl-4">
            <p className="num text-3xl font-bold">{formatBirr(invoice.remaining, locale)}</p>
            <p className="num text-sm text-muted-foreground">{t("ofTotal", { total: formatBirr(invoice.amount, locale) })}</p>
          </div>
          <PaymentForm
            invoiceId={invoice.invoiceId}
            remaining={invoice.remaining}
            backHref={`/fees/class/${invoice.classId}?period=${invoice.periodKey}`}
            backLabel={invoice.classLabel}
          />
          {guardianId ? (
            <Link href={`/fees/family/${guardianId}`} className="flex min-h-12 items-center justify-self-start text-sm text-primary underline underline-offset-4">
              {tp("link")}
            </Link>
          ) : null}
        </>
      )}
      {receipts.length > 0 ? (
        <section aria-labelledby="receipts" className="grid gap-2">
          <h2 id="receipts" className="font-semibold">
            {t("receiptsHeading")}
          </h2>
          <ListSheet>
            {receipts.map((r) => (
              <ListRow
                key={r.receiptId}
                href={`/fees/receipts/${r.receiptId}`}
                title={<span className="num">{t("receiptNo", { no: r.receiptNo })}</span>}
                sub={<span className="num">{[r.cancelled ? t("cancelled") : null, formatEthiopianDate(r.createdAt, locale)].filter(Boolean).join(" · ")}</span>}
                right={
                  <>
                    <span className={cn("num font-semibold", r.cancelled && "line-through")}>{formatBirr(r.amount, locale)}</span>
                    <span className="flex items-center gap-1 text-sm text-primary">
                      <Printer className="size-4" aria-hidden />
                      {t("reprint")}
                    </span>
                  </>
                }
              />
            ))}
          </ListSheet>
        </section>
      ) : null}
      {changes.length > 0 ? (
        <section aria-labelledby="changes" className="grid gap-2">
          <h2 id="changes" className="font-semibold">{t("billChangesHeading")}</h2>
          <ListSheet>
            {changes.map((c) => (
              <ListRow
                key={c.at}
                title={c.cancelled ? t("billCancelled") : <span className="num">{t("billFromTo", { from: formatBirr(c.from, locale), to: formatBirr(c.to, locale) })}</span>}
                sub={<span className="num break-words">{[c.reason, c.by, formatEthiopianDate(c.at, locale)].filter(Boolean).join(" · ")}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}
      {mayChange && (profile.role === "owner" || profile.role === "manager") ? (
        <Link href={`/fees/change?bill=${invoice.invoiceId}`} prefetch={false} className="flex min-h-12 items-center justify-self-start text-sm text-primary underline underline-offset-4">
          {t("billChangeLink")}
        </Link>
      ) : null}
    </div>
  );
}
