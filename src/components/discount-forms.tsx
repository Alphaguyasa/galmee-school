"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { refreshSiblingsAction, saveDiscountRuleAction } from "@/actions/discounts";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { DISCOUNT_KINDS } from "@/lib/discounts";

/** Add a rule: name, kind, a percentage or a fixed amount, and its priority when two rules meet. */
export function DiscountRuleForm() {
  const t = useTranslations("discounts");
  const [state, action, pending] = useActionState(saveDiscountRuleAction, undefined);
  const [type, setType] = useState<"pct" | "amount">("pct");
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="rule-name">{t("name")}</Label>
        <Input id="rule-name" name="name" maxLength={60} required placeholder={t("nameExample")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="rule-kind">{t("kind")}</Label>
        <Select id="rule-kind" name="kind" defaultValue="sibling">
          {DISCOUNT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kind_${k}`)}
            </option>
          ))}
        </Select>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t("type")}</legend>
        <div className="flex flex-wrap gap-4">
          <label className="flex min-h-12 items-center gap-2">
            <input type="radio" name="type" value="pct" checked={type === "pct"} onChange={() => setType("pct")} className="size-5" />
            {t("typePct")}
          </label>
          <label className="flex min-h-12 items-center gap-2">
            <input type="radio" name="type" value="amount" checked={type === "amount"} onChange={() => setType("amount")} className="size-5" />
            {t("typeAmount")}
          </label>
        </div>
      </fieldset>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div className="grid gap-2">
          <Label htmlFor="rule-value">{type === "pct" ? t("valuePct") : t("valueAmount")}</Label>
          <Input id="rule-value" name="value" inputMode="decimal" autoComplete="off" required className="num" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="rule-priority">{t("priority")}</Label>
          <Input id="rule-priority" name="priority" inputMode="numeric" defaultValue="100" className="num" aria-describedby="priority-hint" />
        </div>
      </div>
      <p id="priority-hint" className="text-sm text-muted-foreground">
        {t("priorityHint")}
      </p>
      <FormFeedback state={state} t={t} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t("add")}
      </Button>
    </form>
  );
}

/** Find brothers and sisters again after new students, a parent change or a child leaving. */
export function RefreshSiblings() {
  const t = useTranslations("discounts");
  const [state, action, pending] = useActionState(refreshSiblingsAction, undefined);
  return (
    <form action={action} className="grid gap-3">
      <Button type="submit" variant="outline" size="lg" disabled={pending} aria-busy={pending} className="justify-self-start">
        <RefreshCw className="size-4" aria-hidden />
        {t("refresh")}
      </Button>
      <FormFeedback state={state} t={t} />
    </form>
  );
}
