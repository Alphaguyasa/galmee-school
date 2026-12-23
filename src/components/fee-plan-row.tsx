"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { editFeePlanAction, toggleFeePlanAction } from "@/actions/fees";
import type { FormState } from "@/actions/auth";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";

/** One fee: change its name or amount for the bills to come, or stop billing it. */
export function FeePlanRow({ id, name, amount, about, active, correct = false }: { id: string; name: string; amount: number; about: string; active: boolean; /** Bills already made can be corrected on this database. */ correct?: boolean }) {
  const t = useTranslations("fees");
  const locale = useLocale() as Locale;
  const [editing, setEditing] = useState(false);
  const [state, save, saving] = useActionState(async (prev: FormState, data: FormData): Promise<FormState> => {
    const next = await editFeePlanAction(prev, data).catch((): FormState => ({ error: "errorSave" }));
    if (next?.info) setEditing(false);
    return next;
  }, undefined);
  const [toggled, toggle, toggling] = useActionState(toggleFeePlanAction, undefined);

  return (
    <li className="grid gap-2 border-b py-3">
      <div className="flex items-start justify-between gap-3">
        <span className="grid min-w-0">
          <span className="font-semibold break-words">{name}</span>
          <span className="text-sm break-words text-muted-foreground">{active ? about : `${about} · ${t("planOff")}`}</span>
        </span>
        <span className={active ? "num shrink-0 font-semibold" : "num shrink-0 text-muted-foreground"}>{formatBirr(amount, locale)}</span>
      </div>
      {editing ? (
        <form
          className="grid gap-3 rounded-md border bg-card p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => save(data));
          }}
        >
          <input type="hidden" name="id" value={id} />
          <div className="grid gap-2">
            <Label htmlFor={`name-${id}`}>{t("planName")}</Label>
            <Input id={`name-${id}`} name="name" defaultValue={name} maxLength={80} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`amount-${id}`}>{t("amountBirr")}</Label>
            <Input id={`amount-${id}`} name="amount" defaultValue={String(amount)} inputMode="decimal" autoComplete="off" required />
          </div>
          <p className="text-sm text-muted-foreground">{t("planEditHint")}</p>
          {state?.error ? <FormFeedback state={state} t={t} /> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving} aria-busy={saving}>
              {t("planSave")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              {t("planCancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {active ? (
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>
              {t("planEdit")}
              <span className="sr-only">: {name}</span>
            </Button>
          ) : null}
          <form action={toggle}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="active" value={active ? "0" : "1"} />
            <Button type="submit" variant="outline" disabled={toggling} aria-busy={toggling}>
              {t(active ? "planStop" : "planStart")}
              <span className="sr-only">: {name}</span>
            </Button>
          </form>
          {correct ? (
            <Link href={`/fees/change?plan=${id}`} prefetch={false} className="inline-flex min-h-12 items-center px-1 text-sm text-primary underline underline-offset-4">
              {t("billsPlanLink")}
              <span className="sr-only">: {name}</span>
            </Link>
          ) : null}
        </div>
      )}
      {!editing && state?.info ? <FormFeedback state={state} t={t} /> : null}
      <FormFeedback state={toggled} t={t} />
    </li>
  );
}
