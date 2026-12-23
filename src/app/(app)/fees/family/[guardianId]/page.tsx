import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { FamilyPaymentForm } from "@/components/family-payment-form";
import { StatusBadge } from "@/components/galmee/status-badge";
import type { Locale } from "@/i18n/config";
import { inPayOrder, owedInAll } from "@/lib/family-payment";
import { periodLabel } from "@/lib/fee-period";
import { formatBirr } from "@/lib/money";
import { currentSchoolYear } from "@/lib/school-year";
import { getFamilyStatement } from "@/server/dal/students";
import { uuidParam } from "@/server/validation";

/** One payment for all the children of a parent, or for several months of one child. */
export default async function FamilyPaymentPage({ params }: { params: Promise<{ guardianId: string }> }) {
  const { guardianId } = await params;
  if (!uuidParam.safeParse(guardianId).success) notFound();
  const [family, t, tf, tfam, locale] = await Promise.all([
    getFamilyStatement(guardianId, currentSchoolYear()),
    getTranslations("familyPay"),
    getTranslations("fees"),
    getTranslations("family"),
    getLocale() as Promise<Locale>,
  ]);
  if (!family) notFound();
  const bills = inPayOrder(
    family.children.flatMap((c) => c.bills.map(({ invoiceId, description, periodKey, dueDate, remaining }) => ({ invoiceId, description, periodKey, dueDate, remaining, studentId: c.studentId, fullName: c.fullName, classLabel: c.classLabel }))),
  ).map((b) => ({ ...b, period: periodLabel(b.periodKey, locale, (n) => tf("term", { n })) }));

  return (
    <div className="grid max-w-md gap-4">
      <Link href={`/students/family/${guardianId}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {tfam("link")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold break-words">{t("title")}</h1>
        <p className="break-words text-muted-foreground">{[family.guardianName ?? tfam("noParent"), family.guardianPhone].filter(Boolean).join(" · ")}</p>
      </div>
      {bills.length === 0 ? (
        <StatusBadge tone="ok" icon={CircleCheck} className="justify-self-start">
          {tfam("nothingOwed")}
        </StatusBadge>
      ) : (
        <>
          <div>
            <p className="text-sm font-semibold">{tfam("total")}</p>
            <p className="num text-3xl font-bold">{formatBirr(owedInAll(bills), locale)}</p>
          </div>
          <FamilyPaymentForm bills={bills} />
        </>
      )}
    </div>
  );
}
