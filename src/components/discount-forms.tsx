"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { assignDiscountAction, refreshSiblingsAction, saveDiscountRuleAction } from "@/actions/discounts";
import { KeptForm } from "@/components/galmee/kept-form";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { DISCOUNT_KINDS } from "@/lib/discounts";
import { steady } from "@/lib/galmee/steady";

/** Add a rule: name, kind, a percentage or a fixed amount, and its priority when two rules meet. */
export function DiscountRuleForm() {
  const t = useTranslations("discounts");
  const [state, action, pending] = useActionState(steady(saveDiscountRuleAction), undefined);
  const [type, setType] = useState<"pct" | "amount">("pct");
  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-4">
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
    </KeptForm>
  );
}

/** Find brothers and sisters again after new students, a parent change or a child leaving. */
export function RefreshSiblings() {
  const t = useTranslations("discounts");
  const [state, action, pending] = useActionState(steady(refreshSiblingsAction), undefined);
  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-3">
      <Button type="submit" variant="outline" size="lg" disabled={pending} aria-busy={pending} className="justify-self-start">
        <RefreshCw className="size-4" aria-hidden />
        {t("refresh")}
      </Button>
      <FormFeedback state={state} t={t} />
    </KeptForm>
  );
}

/** Give one student a discount by hand. Brothers-and-sisters rules are not offered: they are found automatically. */
export function AssignDiscountForm({
  students,
  rules,
}: {
  students: { id: string; name: string; classLabel: string }[];
  rules: { id: string; name: string; needsNote: boolean }[];
}) {
  const t = useTranslations("discounts");
  const [state, action, pending] = useActionState(steady(assignDiscountAction), undefined);
  const [rule, setRule] = useState(rules[0]?.id ?? "");
  const noteNeeded = rules.find((r) => r.id === rule)?.needsNote ?? false;
  const classes = [...new Set(students.map((s) => s.classLabel))];
  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="give-student">{t("student")}</Label>
        <Select id="give-student" name="student" required defaultValue="">
          <option value="" disabled>
            {t("pickStudent")}
          </option>
          {classes.map((c) => (
            <optgroup key={c} label={c}>
              {students
                .filter((s) => s.classLabel === c)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="give-rule">{t("rule")}</Label>
        <Select id="give-rule" name="rule" required value={rule} onChange={(e) => setRule(e.target.value)}>
          {rules.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="give-note">{noteNeeded ? t("noteRequired") : t("noteOptional")}</Label>
        <Input id="give-note" name="note" maxLength={200} required={noteNeeded} autoComplete="off" />
      </div>
      <FormFeedback state={state} t={t} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t("give")}
      </Button>
    </KeptForm>
  );
}
