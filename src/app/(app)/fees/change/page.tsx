import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { BillChangeForm, type BillChoice } from "@/components/bill-change-form";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { canChangeBills, getBill, listOpenBills, listPlanBills, listPlanPeriods, type BillDTO } from "@/server/dal/bill-changes";
import { listFeePlans } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { getStudentForEdit } from "@/server/dal/student-edit";
import { billScopeSchema } from "@/server/validation";

/** Correct fee bills already made: one bill, every bill of one fee for a period, or the open bills of one student. */
export default async function ChangeBillsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const scope = billScopeSchema.parse(await searchParams);
  const [{ profile }, available, t, locale] = await Promise.all([getSession(), canChangeBills(), getTranslations("fees"), getLocale() as Promise<Locale>]);
  if (profile.role === "staff") redirect("/fees");
  if (!available) notFound();
  const when = (key: string) => periodLabel(key, locale, (n) => t("term", { n }));
  const toChoice = (b: BillDTO): BillChoice => ({ id: b.id, label: b.description, period: when(b.periodKey), amount: b.amount, paid: b.paid });

  let back = { href: "/fees", label: t("backToFees") };
  let title: string;
  let sub: string;
  let body: React.ReactNode;

  if (scope.bill) {
    const bill = await getBill(scope.bill);
    if (!bill) notFound();
    back = { href: `/fees/pay/${bill.id}`, label: t("backToInvoice") };
    title = t("billTitle");
    sub = [bill.fullName, bill.classLabel, bill.description, when(bill.periodKey), formatBirr(bill.amount, locale)].join(" · ");
    body = <BillChangeForm mode="bill" bills={[toChoice(bill)]} />;
  } else if (scope.student) {
    const [student, bills] = await Promise.all([getStudentForEdit(scope.student), listOpenBills(scope.student)]);
    if (!student) notFound();
    back = { href: `/students/${scope.student}`, label: student.fullName };
    title = t("billsStudentTitle");
    sub = `${student.fullName} · ${student.classLabel}`;
    body = bills.length > 0 ? <BillChangeForm mode="student" bills={bills.map(toChoice)} left={student.status === "left"} /> : <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("billsNoneOpen")}</p>;
  } else if (scope.plan) {
    const plan = (await listFeePlans()).find((p) => p.id === scope.plan);
    if (!plan) notFound();
    back = { href: "/fees/plans", label: t("plans") };
    title = t("billsPlanTitle");
    if (scope.period) {
      const { bills, capped } = await listPlanBills(plan.id, scope.period);
      const sums = [...new Set(bills.map((b) => b.amount + b.discount))].sort((a, b) => a - b);
      sub = [plan.name, plan.grade ?? t("allGrades"), when(scope.period), t("billsCount", { count: bills.length })].join(" · ");
      body =
        bills.length > 0 ? (
          <>
            <p className="num text-sm">{t("billsMadeAt", { price: sums.slice(0, 4).map((n) => formatBirr(n, locale)).join(", ") })}</p>
            {capped ? <p className="text-sm font-semibold text-warning">{t("billsCapped", { count: bills.length })}</p> : null}
            <BillChangeForm mode="plan" bills={bills.map(toChoice)} plan={plan.id} period={scope.period} price={plan.amount} />
          </>
        ) : (
          <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("billsNonePeriod")}</p>
        );
    } else {
      const periods = await listPlanPeriods(plan.id);
      sub = `${plan.name} · ${plan.grade ?? t("allGrades")}`;
      body =
        periods.length > 0 ? (
          <section className="grid gap-2" aria-labelledby="periods">
            <h2 id="periods" className="font-semibold">{t("billsWhichPeriod")}</h2>
            <ListSheet>
              {periods.map((p) => (
                <ListRow key={p.periodKey} href={`/fees/change?plan=${plan.id}&period=${p.periodKey}`} title={when(p.periodKey)} right={<span className="num text-sm text-muted-foreground">{t("billsCount", { count: p.bills })}</span>} />
              ))}
            </ListSheet>
          </section>
        ) : (
          <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("billsNonePlan")}</p>
        );
    }
  } else notFound();

  return (
    <div className="grid max-w-md gap-4">
      <Link href={back.href} className="flex min-h-12 items-center gap-2 justify-self-start text-sm break-words text-primary">
        <ArrowLeft className="size-4 shrink-0" aria-hidden />
        {back.label}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{title}</h1>
        <p className="num break-words text-muted-foreground">{sub}</p>
      </div>
      {body}
    </div>
  );
}
