"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { cancelReceiptAction } from "@/actions/fees";
import { KeptForm } from "@/components/galmee/kept-form";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBilling } from "@/lib/galmee/use-billing";
import { CANCEL_REASONS } from "@/lib/receipt-cancel";
import { steady } from "@/lib/galmee/steady";

/** Under a receipt, for the owner and managers: take back a payment recorded by mistake, with a reason. */
export function CancelReceipt({ receiptId, receiptNo, amount }: { receiptId: string; receiptNo: number; amount: string }) {
  const t = useTranslations("fees");
  const { locked } = useBilling();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof CANCEL_REASONS)[number] | "">("");
  const [other, setOther] = useState("");
  const [state, action, pending] = useActionState(steady(cancelReceiptAction), undefined);
  const text = reason === "other" ? other.trim() : reason ? t(`cancelReasons.${reason}`) : "";

  if (!open)
    return (
      <Button type="button" variant="outline" className="justify-self-start print:hidden" onClick={() => setOpen(true)}>
        {t("cancelOpen")}
      </Button>
    );
  return (
    <KeptForm action={action} className="grid gap-4 rounded-lg border bg-card p-4 print:hidden">
      <input type="hidden" name="receipt" value={receiptId} />
      <input type="hidden" name="reason" value={text} />
      <div className="grid gap-1">
        <h2 className="font-semibold">{t("cancelTitle", { no: receiptNo })}</h2>
        <p className="text-sm text-muted-foreground">{t("cancelExplain", { amount })}</p>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-semibold">{t("cancelWhy")}</legend>
        {CANCEL_REASONS.map((r) => (
          <label key={r} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-accent">
            <input type="radio" name="choice" checked={reason === r} onChange={() => setReason(r)} className="size-5 shrink-0 accent-primary" />
            {t(`cancelReasons.${r}`)}
          </label>
        ))}
        {reason === "other" ? (
          <Input aria-label={t("cancelOther")} placeholder={t("cancelOther")} value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} className="h-12" />
        ) : null}
      </fieldset>
      <FormFeedback state={locked ? { error: "errorLocked" } : state} t={t} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending || locked || text.length < 3} aria-busy={pending}>
          {t("cancelYes")}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
          {t("cancelNo")}
        </Button>
      </div>
    </KeptForm>
  );
}
