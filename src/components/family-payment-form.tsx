"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CircleCheck, CloudOff, TriangleAlert } from "lucide-react";
import { CashGiven } from "@/components/galmee/cash-given";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Locale } from "@/i18n/config";
import { layOut, owedInAll, readAmount, type OpenBill } from "@/lib/family-payment";
import { buildFeePayment, paymentErrorKey, receiptIdOf } from "@/lib/fee-payment";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useBilling } from "@/lib/galmee/use-billing";
import { formatBirr } from "@/lib/money";
import { getOffline } from "@/lib/offline";

type Outcome = { state: "done"; receiptId: string } | { state: "waiting" } | { state: "refused"; error: string };
type Bill = OpenBill & { period: string };

/** One sum for several bills, oldest first. Each bill is its own payment with its own reference and receipt number. */
export function FamilyPaymentForm({ bills }: { bills: Bill[] }) {
  const t = useTranslations("familyPay");
  const tf = useTranslations("fees");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { locked } = useBilling();
  const owed = owedInAll(bills);
  const [text, setText] = useState(owed.toFixed(2));
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [without, setWithout] = useState<ReadonlySet<string>>(new Set());
  // One reference per bill, made here once: sending again after a lost answer cannot record a payment twice.
  const [refs] = useState(() => new Map(bills.map((b) => [b.invoiceId, crypto.randomUUID()])));
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = bills.filter((b) => !without.has(b.invoiceId));
  const amount = readAmount(text);
  const { shares, left } = layOut(amount ?? 0, chosen);
  const share = new Map(shares.map((s) => [s.invoiceId, s.amount]));
  // From the first payment on nothing may change: what was sent is what is shown.
  const started = outcomes.size > 0;
  const money = (n: number) => formatBirr(n, locale);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (amount === null) return setError("errorAmount");
    if (left > 0) return setError("errorOverpayment");
    setError(null);
    setPending(true);
    const { engine } = getOffline();
    const results = new Map(outcomes);
    let failed: string | null = null;
    for (const s of shares) {
      if (results.get(s.invoiceId)?.state === "done" || results.get(s.invoiceId)?.state === "waiting") continue;
      const bill = bills.find((b) => b.invoiceId === s.invoiceId)!;
      const check = buildFeePayment({ invoiceId: s.invoiceId, remaining: bill.remaining, amount: s.amount.toFixed(2), method, reference, clientRef: refs.get(s.invoiceId)! });
      if (!check.ok) {
        results.set(s.invoiceId, { state: "refused", error: check.error });
        continue;
      }
      try {
        const r = await engine.callOrQueue("sc_record_fee_payment", check.args);
        const receiptId = r.status === "ok" ? receiptIdOf(r.data) : null;
        if (receiptId) results.set(s.invoiceId, { state: "done", receiptId });
        else if (r.status === "queued") results.set(s.invoiceId, { state: "waiting" });
        else results.set(s.invoiceId, { state: "refused", error: r.status === "rejected" ? paymentErrorKey(r.error.message) : "errorPayment" });
      } catch (e) {
        failed = e instanceof QueueClosedError ? "errorLocked" : "errorPayment";
        break;
      }
      setOutcomes(new Map(results));
    }
    setOutcomes(new Map(results));
    const all = shares.map((s) => results.get(s.invoiceId));
    const receipts = all.flatMap((o) => (o?.state === "done" ? [o.receiptId] : []));
    if (!failed && receipts.length === shares.length) {
      router.push(receipts.length === 1 ? `/fees/receipts/${receipts[0]}?new=1` : `/fees/receipts/family?ids=${receipts.join(",")}&new=1`);
      return;
    }
    setError(failed);
    setPending(false);
  }

  const states = shares.map((s) => outcomes.get(s.invoiceId));
  const finished = started && states.every((o) => o !== undefined && o.state !== "refused");
  const receipts = states.flatMap((o) => (o?.state === "done" ? [o.receiptId] : []));
  const waiting = owedInAll(shares.flatMap((s) => (outcomes.get(s.invoiceId)?.state === "waiting" ? [{ remaining: s.amount }] : [])));
  const refused = states.some((o) => o?.state === "refused");

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid gap-2">
        <Label htmlFor="amount">{t("amount")}</Label>
        <Input id="amount" value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" autoComplete="off" readOnly={started} aria-describedby="amount-hint" className="num text-xl font-bold" />
        <p id="amount-hint" aria-live="polite" className={`text-sm ${left > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
          {left > 0 ? t("tooMuch", { amount: money(left) }) : t("hint")}
        </p>
      </div>
      <fieldset className="grid gap-2" disabled={started || pending}>
        <legend className="mb-2 font-semibold">{t("bills")}</legend>
        <ul className="divide-y rounded-lg border bg-card">
          {bills.map((b) => {
            const on = !without.has(b.invoiceId);
            const gets = share.get(b.invoiceId) ?? 0;
            const outcome = outcomes.get(b.invoiceId);
            return (
              <li key={b.invoiceId}>
                <label className="flex min-h-14 items-start gap-3 p-3">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setWithout((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(b.invoiceId)) next.add(b.invoiceId);
                        // The sum follows the bills; it can still be typed over.
                        setText(owedInAll(bills.filter((x) => !next.has(x.invoiceId))).toFixed(2));
                        return next;
                      })
                    }
                    className="mt-0.5 size-6 shrink-0 accent-primary"
                  />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="font-semibold break-words">
                      {b.fullName} <span className="font-normal text-muted-foreground">· {b.classLabel}</span>
                    </span>
                    <span className="text-sm break-words text-muted-foreground">
                      {b.description} · {b.period}
                    </span>
                    {outcome?.state === "done" ? (
                      <span className="flex items-center gap-1 text-sm font-semibold text-money-in">
                        <CircleCheck className="size-4 shrink-0" aria-hidden />
                        {t("done")}
                      </span>
                    ) : outcome?.state === "waiting" ? (
                      <span className="flex items-center gap-1 text-sm font-semibold text-warn">
                        <CloudOff className="size-4 shrink-0" aria-hidden />
                        {t("waiting")}
                      </span>
                    ) : outcome?.state === "refused" ? (
                      <span className="flex items-start gap-1 text-sm font-semibold text-destructive">
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {tf(outcome.error)}
                      </span>
                    ) : null}
                  </span>
                  <span className="grid shrink-0 justify-items-end gap-0.5">
                    <span className={`num font-bold ${gets === 0 ? "text-muted-foreground" : ""}`}>{money(gets)}</span>
                    {gets < b.remaining ? <span className="num text-sm text-muted-foreground">{t("of", { amount: money(b.remaining) })}</span> : null}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {!started ? (
        <>
          <div className="grid gap-2">
            <Label htmlFor="method">{tf("method")}</Label>
            <Select id="method" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="cash">{tf("methodCash")}</option>
              <option value="telebirr">{tf("methodTelebirr")}</option>
              <option value="cbe_birr">{tf("methodCbe")}</option>
              <option value="bank">{tf("methodBank")}</option>
              <option value="other">{tf("methodOther")}</option>
            </Select>
          </div>
          {method === "cash" ? (
            amount !== null && left === 0 ? <CashGiven total={amount} lang={locale} birr={money} /> : null
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="reference">{tf("reference")}</Label>
              <Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" maxLength={60} />
            </div>
          )}
        </>
      ) : null}
      <div aria-live="polite" className="grid gap-3 empty:hidden">
        {error || locked ? <p className="text-sm text-destructive">{tf(locked ? "errorLocked" : error!)}</p> : null}
        {waiting > 0 && !pending ? (
          <p className="flex items-start gap-2 rounded-md border border-warn p-3">
            <CloudOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
            {t("queued", { amount: money(waiting) })}
          </p>
        ) : null}
        {refused && !pending ? <p className="rounded-md border border-destructive p-3 text-sm">{t("partly")}</p> : null}
      </div>
      {receipts.length > 0 && !pending ? (
        <Link href={`/fees/receipts/family?ids=${receipts.join(",")}`} className={buttonVariants({ size: "lg", variant: "outline" })}>
          {t("receipt")}
        </Link>
      ) : null}
      {finished ? null : (
        <Button type="submit" size="lg" disabled={pending || locked || shares.length === 0} aria-busy={pending} className="h-auto min-h-12 whitespace-normal">
          {t(started ? "again" : "record", { count: shares.length })}
        </Button>
      )}
    </form>
  );
}
