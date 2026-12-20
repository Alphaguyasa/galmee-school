import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CircleCheck, CircleDashed, CircleAlert, Phone, ReceiptText } from "lucide-react";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { addisToday, shiftDay } from "@/lib/school-year";
import { attendanceSummary, feeSummary, orderInvoices } from "@/lib/student-profile";
import { getStudentProfile, signedPhotoUrls } from "@/server/dal/students";
import { uuidParam } from "@/server/validation";

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  const today = addisToday();
  const since = shiftDay(today, -30);
  const [s, t, tf, tfam, locale] = await Promise.all([
    getStudentProfile(id, since),
    getTranslations("student"),
    getTranslations("fees"),
    getTranslations("family"),
    getLocale() as Promise<Locale>,
  ]);
  if (!s) notFound();
  const photo = s.photoPath ? (await signedPhotoUrls([s.photoPath]))[s.photoPath] : undefined;
  const fees = feeSummary(s.invoices, today);
  const att = attendanceSummary(s.attendance, since, today);
  const year = attendanceSummary(s.yearAttendance, "0000-01-01", today);
  const period = (key: string) => periodLabel(key, locale, (n) => tf("term", { n }));

  return (
    <div className="grid max-w-2xl gap-5">
      <Link href={`/students?class=${s.classId}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {s.classLabel}
      </Link>

      <div className="flex items-start gap-4">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
          <img src={photo} alt="" className="size-20 shrink-0 rounded-md border object-cover" />
        ) : null}
        <div className="grid min-w-0 gap-1">
          <h1 className="text-[1.5625rem] leading-tight font-bold break-words">{s.fullName}</h1>
          <p className="text-sm text-muted-foreground">
            {s.classLabel}
            {s.rollNo !== null ? ` · ${t("roll", { n: s.rollNo })}` : ""}
            {s.studentNo ? ` · ${t("number", { no: s.studentNo })}` : ""}
            {s.status === "left" || s.status === "graduated" ? ` · ${t(`status.${s.status}`)}` : ""}
          </p>
        </div>
      </div>

      <section aria-labelledby="parent" className="grid gap-1 rounded-lg border bg-card p-4">
        <h2 id="parent" className="text-sm font-semibold text-muted-foreground">{t("parent")}</h2>
        <p className="font-semibold break-words">{s.guardianName ?? t("noParent")}</p>
        {s.guardianPhone ? (
          <a href={`tel:${s.guardianPhone}`} className="num flex min-h-11 w-fit items-center gap-2 text-primary underline underline-offset-4">
            <Phone className="size-4" aria-hidden />
            {s.guardianPhone}
          </a>
        ) : null}
        {s.guardianId ? (
          <Link href={`/students/family/${s.guardianId}`} className="text-sm font-semibold text-primary underline underline-offset-4">
            {tfam("link")}
          </Link>
        ) : null}
        {s.siblings.length > 0 ? (
          <p className="text-sm">
            {t("siblings")}{" "}
            {s.siblings.map((b, i) => (
              <span key={b.studentId}>
                {i > 0 ? ", " : ""}
                <Link href={`/students/${b.studentId}`} className="underline underline-offset-4">{b.fullName}</Link> ({b.classLabel})
              </span>
            ))}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="fees" className="grid gap-2">
        <h2 id="fees" className="font-semibold">{t("feesHeading")}</h2>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-0.5 rounded-lg border bg-card p-3">
            <span className="text-xs text-muted-foreground">{t("owed")}</span>
            <span className={fees.owed > 0 ? "num text-xl font-bold text-urgent" : "num text-xl font-bold"}>{formatBirr(fees.owed, locale)}</span>
            {fees.overdue > 0 ? <span className="text-xs font-semibold text-urgent">{t("overdue", { count: fees.overdue })}</span> : null}
          </div>
          <div className="grid gap-0.5 rounded-lg border bg-card p-3">
            <span className="text-xs text-muted-foreground">{t("paid")}</span>
            <span className="num text-xl font-bold text-money-in">{formatBirr(fees.paid, locale)}</span>
            <span className="text-xs text-muted-foreground">{t("ofBilled", { total: formatBirr(fees.billed, locale) })}</span>
          </div>
        </div>
        {s.invoices.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-center text-sm">{t("noBills")}</p>
        ) : (
          <ListSheet>
            {orderInvoices(s.invoices).map((i) => (
              <ListRow
                key={i.invoiceId}
                href={`/fees/pay/${i.invoiceId}`}
                title={`${i.description} · ${period(i.periodKey)}`}
                sub={i.remaining > 0 ? <span className="num">{t("left", { amount: formatBirr(i.remaining, locale), total: formatBirr(i.amount, locale) })}</span> : <span className="num">{formatBirr(i.amount, locale)}</span>}
                right={
                  i.status === "paid" ? (
                    <StatusBadge tone="ok" icon={CircleCheck}>{tf("statusPaid")}</StatusBadge>
                  ) : i.paid > 0 ? (
                    <StatusBadge tone="warn" icon={CircleDashed}>{tf("statusPartial")}</StatusBadge>
                  ) : (
                    <StatusBadge tone="urgent" icon={CircleAlert}>{tf("statusUnpaid")}</StatusBadge>
                  )
                }
              />
            ))}
          </ListSheet>
        )}
      </section>

      {s.receipts.length > 0 ? (
        <section aria-labelledby="receipts" className="grid gap-2">
          <h2 id="receipts" className="font-semibold">{t("receipts")}</h2>
          <ListSheet>
            {s.receipts.map((r) => (
              <ListRow
                key={r.receiptId}
                href={`/fees/receipts/${r.receiptId}`}
                mark={<ReceiptText className="size-4 text-muted-foreground" aria-hidden />}
                title={<span className="num">{formatBirr(r.amount, locale)}</span>}
                sub={`${t("receiptNo", { no: r.receiptNo })} · ${formatEthiopianDate(r.createdAt, locale)} · ${period(r.periodKey)}`}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      <section aria-labelledby="attendance" className="grid gap-1 rounded-lg border bg-card p-4">
        <h2 id="attendance" className="font-semibold">{t("attendanceHeading")}</h2>
        {att.marked === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noAttendance")}</p>
        ) : (
          <>
            <p className="text-sm">{t("attendanceLine", { marked: att.marked, present: att.present, absent: att.absent, late: att.late })}</p>
            {att.lastAbsent ? <p className="text-sm text-muted-foreground">{t("lastAbsent", { date: formatEthiopianDate(att.lastAbsent, locale) })}</p> : null}
          </>
        )}
        {year.marked > att.marked ? (
          <p className="text-sm">{t("yearLine", { marked: year.marked, present: year.present, absent: year.absent, late: year.late })}</p>
        ) : null}
      </section>
    </div>
  );
}
