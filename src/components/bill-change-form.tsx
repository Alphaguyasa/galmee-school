"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { changeBillsAction } from "@/actions/bills";
import { KeptForm } from "@/components/galmee/kept-form";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { paidAbove, reasonsFor, type BillChange, type BillReason } from "@/lib/bill-change";
import { useBilling } from "@/lib/galmee/use-billing";
import { formatBirr } from "@/lib/money";
import { steady } from "@/lib/galmee/steady";

export type BillChoice = { id: string; label: string; period: string; amount: number; paid: number };

const choice = "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border bg-card px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-accent";

/**
 * Correct fee bills already made. One bill: another amount, or cancel it. One fee and period: the right price for all of
 * them. One student: cancel the ticked bills (a child who left).
 */
export function BillChangeForm({ mode, bills, plan, period, price, left = false }: { mode: "bill" | "plan" | "student"; bills: BillChoice[]; plan?: string; period?: string; price?: number; /** The student left the school: every open bill is ticked. */ left?: boolean }) {
  const t = useTranslations("fees");
  const locale = useLocale() as Locale;
  const { locked } = useBilling();
  const [change, setChange] = useState<BillChange>(mode === "plan" ? "price" : mode === "student" ? "cancel" : "amount");
  const [amount, setAmount] = useState(price ? String(price) : "");
  const [ticked, setTicked] = useState(() => new Set(left ? bills.map((b) => b.id) : []));
  const [reason, setReason] = useState<BillReason | "">(left ? "left" : "");
  const [other, setOther] = useState("");
  const [state, action, pending] = useActionState(steady(changeBillsAction), undefined);

  const text = reason === "other" ? other.trim() : reason ? t(`billReasons.${reason}`) : "";
  const typed = typedNumber(amount) ?? Number.NaN;
  const above = change === "cancel" ? 0 : paidAbove(bills, typed);
  const chosen = mode === "student" ? bills.filter((b) => ticked.has(b.id)) : bills;
  const waived = chosen.reduce((s, b) => s + Math.round((b.amount - b.paid) * 100), 0) / 100;

  if (state?.info)
    return (
      <div className="grid gap-2">
        <FormFeedback state={state} t={t} />
        {state.values?.kept ? <p className="text-sm">{t(change === "price" ? "billsKept" : "billKept", { count: state.values.kept })}</p> : null}
      </div>
    );

  return (
    <KeptForm action={action} className="grid gap-5">
      <input type="hidden" name="change" value={change} />
      <input type="hidden" name="reason" value={text} />
      <input type="hidden" name="plan" value={plan ?? ""} />
      <input type="hidden" name="period" value={period ?? ""} />
      {plan ? null : chosen.map((b) => <input key={b.id} type="hidden" name="bill" value={b.id} />)}

      {mode === "bill" ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t("billWhat")}</legend>
          {(["amount", "cancel"] as const).map((c) => (
            <label key={c} className={choice}>
              <input
                type="radio"
                name="what"
                checked={change === c}
                onChange={() => {
                  setChange(c);
                  setReason("");
                }}
                className="size-5 shrink-0 accent-primary"
              />
              {t(c === "amount" ? "billOtherAmount" : "billCancel")}
            </label>
          ))}
        </fieldset>
      ) : null}

      {change === "cancel" ? <input type="hidden" name="amount" value="" /> : (
        <div className="grid gap-2">
          <Label htmlFor="bill-amount">{t(change === "price" ? "billRightPrice" : "billNewAmount")}</Label>
          <Input id="bill-amount" name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoComplete="off" required aria-describedby="bill-amount-hint" className="num h-12" />
          <p id="bill-amount-hint" className="text-sm text-muted-foreground">
            {t(change === "price" ? "billPriceHint" : "billAmountHint")}
          </p>
          {above > 0 ? <p className="text-sm font-semibold text-warning">{t("billPaidAbove", { count: above })}</p> : null}
        </div>
      )}

      {mode === "student" ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t("billsWhich")}</legend>
          {bills.map((b) => (
            <label key={b.id} className={choice}>
              <input
                type="checkbox"
                checked={ticked.has(b.id)}
                onChange={(e) => {
                  const next = new Set(ticked);
                  if (e.target.checked) next.add(b.id);
                  else next.delete(b.id);
                  setTicked(next);
                }}
                className="size-5 shrink-0 accent-primary"
              />
              <span className="grid min-w-0 flex-1">
                <span className="break-words">{b.label}</span>
                <span className="num text-sm text-muted-foreground">{b.period}</span>
              </span>
              <span className="num shrink-0 font-semibold">{formatBirr(b.amount - b.paid, locale)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">{t("cancelWhy")}</legend>
        {reasonsFor(change).map((r) => (
          <label key={r} className={choice}>
            <input type="radio" name="choice" checked={reason === r} onChange={() => setReason(r)} className="size-5 shrink-0 accent-primary" />
            {t(`billReasons.${r}`)}
          </label>
        ))}
        {reason === "other" ? <Input aria-label={t("cancelOther")} placeholder={t("cancelOther")} value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} className="h-12" /> : null}
      </fieldset>

      {change === "cancel" && chosen.length > 0 ? <p className="rounded-md bg-accent p-3 text-sm">{t("billCancelEffect", { amount: formatBirr(waived, locale) })}</p> : null}
      <FormFeedback state={locked ? { error: "errorLocked" } : state} t={t} />
      <Button type="submit" size="lg" variant={change === "cancel" ? "destructive" : "default"} disabled={pending || locked || chosen.length === 0 || text.length < 3} aria-busy={pending} className="h-auto min-h-12 whitespace-normal">
        {change === "cancel" ? t("billCancelYes", { count: chosen.length }) : change === "price" ? t("billPriceYes", { count: chosen.length }) : t("billAmountYes")}
      </Button>
    </KeptForm>
  );
}
