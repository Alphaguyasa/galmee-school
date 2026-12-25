import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, BadgePercent, Ban, CircleCheck, CircleDashed, CircleAlert, FileText, Pencil, Phone, ReceiptText } from "lucide-react";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { parentTelegramIsOn } from "@/lib/parent-telegram";
import { addisToday, shiftDay } from "@/lib/school-year";
import { attendanceSummary, feeSummary, orderInvoices, termLines } from "@/lib/student-profile";
import { cn } from "@/lib/utils";
import { listCancelledBills } from "@/server/dal/bill-changes";
import { listClassTermRanks } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listStudentDiscounts } from "@/server/dal/student-edit";
import { getStudentProfile, signedPhotoUrls } from "@/server/dal/students";
import { uuidParam } from "@/server/validation";

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  const today = addisToday();
  const since = shiftDay(today, -30);
  const [s, t, tl, tf, tfam, tpay, tm, tg, locale, session] = await Promise.all([
    getStudentProfile(id, since),
    getTranslations("student"),
    getTranslations("letter"),
    getTranslations("fees"),
    getTranslations("family"),
    getTranslations("familyPay"),
    getTranslations("marks"),
    getTranslations("parentTelegram"),
    getLocale() as Promise<Locale>,
    getSession(),
  ]);
  if (!s) notFound();
  // Whole-report marks are for the office; teachers see their own subjects on the marks screen.
  const office = session.profile.role === "owner" || session.profile.role === "manager";
  const terms = office
    ? termLines(await Promise.all([1, 2, 3, 4].map((n) => listClassTermRanks(s.classId, s.academicYear, n))), s.enrollmentId)
    : [];
  const [discounts, gone] = await Promise.all([
    listStudentDiscounts(id),
    listCancelledBills(s.invoices.filter((i) => i.status === "paid").map((i) => i.invoiceId)),
  ]);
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
          {discounts.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {discounts.map((d) => (
                <li key={d.id}>
                  <StatusBadge tone="ok" icon={BadgePercent} className="whitespace-normal">
                    {d.ruleName} · {t(d.auto ? "discountAuto" : "discountGiven")}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          ) : null}
          {office ? (
            <div className="mt-1 flex flex-wrap gap-2">
              <Link href={`/students/${s.studentId}/edit`} className={buttonVariants({ variant: "outline" })}>
                <Pencil className="size-4" aria-hidden />
                {t("edit")}
              </Link>
              <Link href={`/students/${s.studentId}/letter`} prefetch={false} className={buttonVariants({ variant: "outline" })}>
                <FileText className="size-4" aria-hidden />
                {tl("link")}
              </Link>
            </div>
          ) : null}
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
        {s.guardianId ? (
          <Link href={`/fees/family/${s.guardianId}`} className="flex min-h-11 w-fit items-center text-sm font-semibold text-primary underline underline-offset-4">
            {tpay("link")}
          </Link>
        ) : null}
        {s.guardianId && parentTelegramIsOn() ? (
          <Link href={`/students/family/${s.guardianId}/telegram`} prefetch={false} className="flex min-h-11 w-fit items-center text-sm font-semibold text-primary underline underline-offset-4">
            {tg("link")}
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
                  gone.has(i.invoiceId) && i.status === "paid" ? (
                    <StatusBadge tone="neutral" icon={Ban}>{tf("billCancelled")}</StatusBadge>
                  ) : i.status === "paid" ? (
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
        {office && fees.owed > 0 ? (
          <Link href={`/fees/change?student=${s.studentId}`} prefetch={false} className={s.status === "left" ? cn(buttonVariants({ variant: "outline" }), "h-auto min-h-12 justify-self-start whitespace-normal") : "flex min-h-12 items-center justify-self-start text-sm text-primary underline underline-offset-4"}>
            {tf(s.status === "left" ? "billsLeftLink" : "billsStudentLink")}
          </Link>
        ) : null}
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
                title={<span className={cn("num", r.cancelled && "line-through")}>{formatBirr(r.amount, locale)}</span>}
                sub={`${r.cancelled ? `${t("receiptCancelled")} · ` : ""}${t("receiptNo", { no: r.receiptNo })} · ${formatEthiopianDate(r.createdAt, locale)} · ${period(r.periodKey)}`}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {office ? (
        <section aria-labelledby="marks" className="grid gap-1 rounded-lg border bg-card p-4">
          <h2 id="marks" className="font-semibold">{t("marksHeading")}</h2>
          {terms.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noMarks")}</p>
          ) : (
            <ul className="grid gap-1">
              {terms.map((l) => (
                <li key={l.term} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span>
                    <span className="font-semibold">{tm("termN", { n: l.term })}</span>
                    {": "}
                    <span className="num">{t("marksTermLine", { average: l.average, rank: l.rank, size: l.size })}</span>
                  </span>
                  <Link href={`/marks/report-cards?class=${s.classId}&term=${l.term}`} className="flex min-h-11 items-center text-primary underline-offset-4 hover:underline">
                    {t("reportCard")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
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
