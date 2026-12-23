"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { addOpeningBalanceAction } from "@/actions/fees";
import { KeptForm } from "@/components/galmee/kept-form";
import { BirrInput } from "@/components/galmee/birr-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { steady } from "@/lib/galmee/steady";

/** One student's balance from before: amount, optional note, save once. */
export function OpeningBalanceForm({ enrollmentId, studentName }: { enrollmentId: string; studentName: string }) {
  const t = useTranslations("opening");
  const id = useId();
  const [state, action, pending] = useActionState(steady(addOpeningBalanceAction), undefined);
  const errId = `${id}-err`;

  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-2" aria-label={studentName}>
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-amount`}>{t("amount")}</Label>
          <BirrInput
            id={`${id}-amount`}
            name="amount"
            unitLabel={t("unit")}
            required
            aria-invalid={state?.error === "errorAmount" || undefined}
            aria-describedby={state?.error ? errId : undefined}
          />
        </div>
        <Button type="submit" disabled={pending} aria-busy={pending} className="min-h-12">
          {t("save")}
        </Button>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-note`} className="text-sm font-normal text-muted-foreground">
          {t("note")}
        </Label>
        <Input id={`${id}-note`} name="note" maxLength={80} autoComplete="off" placeholder={t("notePlaceholder")} />
      </div>
      {state?.error ? (
        <p id={errId} role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
    </KeptForm>
  );
}
