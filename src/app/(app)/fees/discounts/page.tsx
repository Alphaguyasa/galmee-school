import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CircleCheck, CircleDashed } from "lucide-react";
import { removeDiscountAction, toggleDiscountRuleAction } from "@/actions/discounts";
import { AssignDiscountForm, DiscountRuleForm, RefreshSiblings } from "@/components/discount-forms";
import { StatusBadge } from "@/components/galmee/status-badge";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { canManageDiscounts, needsNote } from "@/lib/discounts";
import { currentSchoolYear } from "@/lib/school-year";
import { formatBirr } from "@/lib/money";
import { listDiscountHolders, listDiscountRules, listStudentOptions } from "@/server/dal/discounts";
import { getSession } from "@/server/dal/session";
import { TapForm } from "@/components/galmee/tap-form";

/** Discount rules (sibling, staff child, scholarship, sponsor): owner and managers. */
export default async function DiscountsPage() {
  const { profile } = await getSession();
  if (!canManageDiscounts(profile.role)) redirect("/fees");
  const [locale, t, rules] = await Promise.all([getLocale() as Promise<Locale>, getTranslations("discounts"), listDiscountRules()]);
  const students = rules === null ? [] : await listStudentOptions(currentSchoolYear());
  const holders = rules === null ? [] : await listDiscountHolders(students, rules);
  const manualRules = (rules ?? []).filter((r) => r.active && r.kind !== "sibling").map((r) => ({ id: r.id, name: r.name, needsNote: needsNote(r.kind) }));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:max-w-xl">
      <Link href="/fees" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>

      {rules === null ? (
        <p role="status" className="rounded-md border bg-card p-3">
          {t("notReady")}
        </p>
      ) : (
        <>
          <section aria-labelledby="rules-title" className="grid gap-2">
            <h2 id="rules-title" className="font-bold">
              {t("rules")}
            </h2>
            {rules.length === 0 ? (
              <p className="rounded-md border bg-card p-3 text-sm">{t("none")}</p>
            ) : (
              <ul className="divide-y rounded-md border bg-card">
                {rules.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
                    <span className="grid min-w-0 gap-0.5">
                      <span className="font-semibold break-words">{r.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {t(`kind_${r.kind}`)} · {r.pct !== null ? t("pctOff", { pct: r.pct }) : t("amountOff", { amount: formatBirr(r.amount ?? 0, locale) })} ·{" "}
                        {t("students", { count: r.students })}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge tone={r.active ? "ok" : "neutral"} icon={r.active ? CircleCheck : CircleDashed}>{r.active ? t("on") : t("off")}</StatusBadge>
                      <TapForm action={toggleDiscountRuleAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="active" value={r.active ? "0" : "1"} />
                        <Button type="submit" variant="outline" className="min-h-12">
                          {r.active ? t("turnOff") : t("turnOn")}
                          {/* The visible words stay first in the spoken name. */}
                          <span className="sr-only">: {r.name}</span>
                        </Button>
                      </TapForm>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="siblings-title" className="grid gap-2 rounded-md border bg-card p-4">
            <h2 id="siblings-title" className="font-bold">
              {t("siblingsTitle")}
            </h2>
            <p className="text-sm">{t("siblingsWhy")}</p>
            <RefreshSiblings />
          </section>

          <section aria-labelledby="holders-title" className="grid gap-2">
            <h2 id="holders-title" className="font-bold">
              {t("holdersTitle", { count: holders.length })}
            </h2>
            {holders.length === 0 ? (
              <p className="rounded-md border bg-card p-3 text-sm">{t("holdersNone")}</p>
            ) : (
              <ul className="divide-y rounded-md border bg-card">
                {holders.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                    <span className="grid min-w-0 gap-0.5">
                      <span className="font-semibold break-words">{h.studentName}</span>
                      <span className="text-sm text-muted-foreground break-words">
                        {h.classLabel} · {h.ruleName} · {h.source === "auto_sibling" ? t("sourceAuto") : t("sourceManual")}
                        {h.note ? ` · ${h.note}` : ""}
                      </span>
                    </span>
                    <TapForm action={removeDiscountAction}>
                      <input type="hidden" name="id" value={h.id} />
                      <Button type="submit" variant="outline" className="min-h-12">
                        {t("remove")}
                        <span className="sr-only">: {h.studentName}</span>
                      </Button>
                    </TapForm>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {manualRules.length > 0 && students.length > 0 ? (
            <section aria-labelledby="give-title" className="grid gap-3">
              <h2 id="give-title" className="font-bold">
                {t("giveTitle")}
              </h2>
              <AssignDiscountForm
                students={students.map(({ id, name, classLabel }) => ({ id, name, classLabel }))}
                rules={manualRules}
              />
            </section>
          ) : null}

          <section aria-labelledby="add-title" className="grid gap-3">
            <h2 id="add-title" className="font-bold">
              {t("addTitle")}
            </h2>
            <DiscountRuleForm />
          </section>
        </>
      )}
    </div>
  );
}
