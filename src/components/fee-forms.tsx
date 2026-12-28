"use client";

import { Fragment, useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CloudOff, MessageSquareText } from "lucide-react";
import { addFeePlanAction, generateInvoicesAction, previewInvoicesAction, sendRemindersAction } from "@/actions/fees";
import { KeptForm } from "@/components/galmee/kept-form";
import { FormFeedback } from "@/components/form-feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Locale } from "@/i18n/config";
import type { BillingPreview } from "@/lib/billing-preview";
import { buildFeePayment, paymentErrorKey, receiptIdOf } from "@/lib/fee-payment";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { dueDays } from "@/lib/fee-due";
import { formatBirr } from "@/lib/money";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";
import { steady } from "@/lib/galmee/steady";

export function GenerateInvoicesForm({
  options,
  defaultValue,
  today,
}: {
  options: { value: string; label: string }[];
  defaultValue: string;
  /** YYYY-MM-DD in Addis Ababa. */
  today: string;
}) {
  const t = useTranslations("fees");
  const locale = useLocale() as Locale;
  const [state, action, pending] = useActionState(steady(generateInvoicesAction), undefined);
  const [period, setPeriod] = useState(defaultValue);
  const [preview, setPreview] = useState<BillingPreview | null>(null);
  const [error, setError] = useState<"errorRole" | "errorPreview" | null>(null);
  const [checking, startChecking] = useTransition();
  const due = dueDays(period.split(":")[1], today);

  function check() {
    setError(null);
    startChecking(async () => {
      const r = await previewInvoicesAction(period).catch(() => ({ ok: false, error: "errorPreview" }) as const);
      if (r.ok) setPreview(r.preview);
      else setError(r.error);
    });
  }

  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="period">{t("generateFor")}</Label>
        <div className="flex gap-2">
          <Select
            id="period"
            name="period"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              setPreview(null);
              setError(null);
            }}
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {preview ? null : (
            <Button type="button" onClick={check} disabled={checking} aria-busy={checking}>
              {t("previewCheck")}
            </Button>
          )}
        </div>
      </div>
      <div aria-live="polite" className="grid gap-3">
        {error ? <p className="text-sm text-destructive">{t(error)}</p> : null}
        {preview ? <PreviewCard preview={preview} locale={locale} /> : null}
      </div>
      {preview && preview.bills > 0 ? (
        <div className="grid gap-2">
          <Label htmlFor="due">{t("dueDay")}</Label>
          <Select key={period} id="due" name="due" defaultValue={due.usual}>
            {due.days.map((d) => (
              <option key={d} value={d}>
                {formatEthiopianDate(d, locale)}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {preview && preview.bills > 0 ? (
        <Button type="submit" size="lg" className="h-auto min-h-12 whitespace-normal" disabled={pending} aria-busy={pending}>
          {t("previewCreate", { count: preview.bills })}
        </Button>
      ) : null}
      <FormFeedback state={state} t={t} />
    </KeptForm>
  );
}

/** The bills about to be made, in figures the director can check against the register before saying yes. */
function PreviewCard({ preview: p, locale }: { preview: BillingPreview; locale: Locale }) {
  const t = useTranslations("fees");
  const line = (label: string, value: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className={strong ? "num shrink-0 text-lg font-bold" : "num shrink-0 font-semibold"}>{value}</dd>
    </div>
  );
  return (
    <div className="grid gap-2 rounded-md border bg-card p-3 text-sm">
      {p.bills === 0 ? (
        <p className="font-semibold">{t("previewNothing")}</p>
      ) : (
        <dl className="grid gap-1.5">
          {line(t("previewStudents", { count: p.students }), formatBirr(p.full, locale))}
          {p.discounts.map((d) => (
            <Fragment key={d.ruleName}>{line(t("previewDiscount", { name: d.ruleName, count: d.bills }), `−${formatBirr(d.off, locale)}`)}</Fragment>
          ))}
          {line(t("previewTotal"), formatBirr(p.total, locale), true)}
        </dl>
      )}
      {p.already > 0 ? <p className="text-muted-foreground">{t("previewAlready", { count: p.already })}</p> : null}
      {p.noFee > 0 ? <p className="font-semibold text-warn">{t("previewNoFee", { count: p.noFee })}</p> : null}
    </div>
  );
}

export function FeePlanForm({ grades }: { grades: string[] }) {
  const t = useTranslations("fees");
  const [state, action, pending] = useActionState(steady(addFeePlanAction), undefined);
  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="name">{t("planName")}</Label>
        <Input id="name" name="name" placeholder={t("planNameExample")} maxLength={80} required />
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="grade">{t("planGrade")}</Label>
          <Select id="grade" name="grade" defaultValue="">
            <option value="">{t("allGrades")}</option>
            {grades.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="planPeriod">{t("planPeriod")}</Label>
          <Select id="planPeriod" name="period" defaultValue="monthly">
            <option value="monthly">{t("periodMonthly")}</option>
            <option value="term">{t("periodTerm")}</option>
            <option value="annual">{t("periodAnnual")}</option>
          </Select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="amount">{t("amountBirr")}</Label>
        <Input id="amount" name="amount" inputMode="decimal" autoComplete="off" required />
      </div>
      <FormFeedback state={state} t={t} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t("addPlan")}
      </Button>
    </KeptForm>
  );
}

/**
 * Records a fee payment straight from the phone. With no network it waits in the
 * phone's queue and is sent on reconnect; the same `client_ref` on every try
 * means a retry or a double tap can never count it twice.
 */
export function PaymentForm({
  invoiceId,
  remaining,
  backHref,
  backLabel,
}: {
  invoiceId: string;
  remaining: number;
  backHref: string;
  backLabel: string;
}) {
  const t = useTranslations("fees");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { locked } = useBilling();
  // One id per form: retries of the same submit cannot record the payment twice.
  const [clientRef] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<number | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const check = buildFeePayment({
      invoiceId,
      remaining,
      amount: String(form.get("amount") ?? ""),
      method: String(form.get("method") ?? "cash"),
      reference: String(form.get("reference") ?? ""),
      clientRef,
    });
    if (!check.ok) return setError(check.error);

    setPending(true);
    setError(null);
    try {
      const result = await getOffline().engine.callOrQueue("sc_record_fee_payment", check.args);
      if (result.status === "ok") {
        const receiptId = receiptIdOf(result.data);
        if (receiptId) {
          router.push(`/fees/receipts/${receiptId}?new=1`);
          return;
        }
        setError("errorPayment");
      } else if (result.status === "queued") {
        setQueued(check.args.p_amount);
      } else {
        setError(paymentErrorKey(result.error.message));
      }
    } catch (e) {
      setError(e instanceof QueueClosedError ? "errorLocked" : "errorPayment");
    }
    setPending(false);
  }

  if (queued !== null) {
    return (
      <div className="grid gap-4">
        <p role="status" className="flex items-start gap-2 rounded-md border border-warn p-3">
          <CloudOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          {t("paymentQueued", { amount: formatBirr(queued, locale) })}
        </p>
        <Link href={backHref} className={buttonVariants({ size: "lg", variant: "outline" })}>
          {backLabel}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div className="grid gap-2">
        <Label htmlFor="amount">{t("amountBirr")}</Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={remaining.toFixed(2)}
          className="num text-xl font-bold"
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="method">{t("method")}</Label>
        <Select id="method" name="method" defaultValue="cash">
          <option value="cash">{t("methodCash")}</option>
          <option value="telebirr">{t("methodTelebirr")}</option>
          <option value="cbe_birr">{t("methodCbe")}</option>
          <option value="bank">{t("methodBank")}</option>
          <option value="other">{t("methodOther")}</option>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reference">{t("reference")}</Label>
        <Input id="reference" name="reference" autoComplete="off" maxLength={60} />
      </div>
      {error || locked ? (
        <p role="alert" className="text-sm text-destructive">
          {t(locked ? "errorLocked" : error!)}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || locked} aria-busy={pending}>
        {t("recordPayment")}
      </Button>
    </form>
  );
}

export function SendRemindersForm({
  classId,
  period,
  unpaidCount,
}: {
  classId: string;
  period: string;
  unpaidCount: number;
}) {
  const t = useTranslations("fees");
  const [state, action, pending] = useActionState(steady(sendRemindersAction), undefined);
  return (
    <KeptForm action={action} className="grid gap-2 border-l-2 border-margin py-1 pl-4">
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="period" value={period} />
      <h2 className="font-semibold">{t("remindHeading")}</h2>
      <p className="text-sm text-muted-foreground">{t("remindHint")}</p>
      <Button type="submit" variant="outline" disabled={pending} aria-busy={pending} className="justify-self-start">
        <MessageSquareText className="size-4" aria-hidden />
        {t("remindButton", { count: unpaidCount })}
      </Button>
      {state && "error" in state ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
      {state && "queued" in state ? (
        <div role="status" className="grid gap-1 rounded-md bg-accent p-3 text-sm">
          <p className="font-semibold">{t("remindQueued", { count: state.queued })}</p>
          {state.alreadyToday > 0 ? <p>{t("remindAlready", { count: state.alreadyToday })}</p> : null}
          {state.noPhone > 0 ? <p>{t("remindNoPhone", { count: state.noPhone })}</p> : null}
        </div>
      ) : null}
    </KeptForm>
  );
}
