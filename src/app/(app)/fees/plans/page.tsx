import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { FeePlanRow } from "@/components/fee-plan-row";
import { FeePlanForm } from "@/components/fee-forms";
import { canChangeBills } from "@/server/dal/bill-changes";
import { listFeePlans } from "@/server/dal/fees";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";

export default async function FeePlansPage() {
  const [{ profile }, plans, classes, mayChange, t] = await Promise.all([
    getSession(),
    listFeePlans(),
    listClasses(),
    canChangeBills(),
    getTranslations("fees"),
  ]);
  if (profile.role === "staff") redirect("/fees");
  const grades = [...new Set(classes.map((c) => c.grade))];
  const periodWord = { monthly: t("periodMonthly"), term: t("periodTerm"), annual: t("periodAnnual") } as Record<string, string>;

  return (
    <div className="grid max-w-md gap-4">
      <Link href="/fees" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("backToFees")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("plans")}</h1>
      {plans.length > 0 ? (
        <ul className="border-t">
          {plans.map((p) => (
            <FeePlanRow key={p.id} id={p.id} name={p.name} amount={p.amount} active={p.active} correct={mayChange} about={`${p.grade ?? t("allGrades")} · ${periodWord[p.period] ?? p.period}`} />
          ))}
        </ul>
      ) : (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noPlans")}</p>
      )}
      <h2 className="text-lg font-semibold">{t("addPlan")}</h2>
      <FeePlanForm grades={grades} />
    </div>
  );
}
