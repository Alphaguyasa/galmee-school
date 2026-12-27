"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { editSubjectAction, removeSubjectAction } from "@/actions/marks";
import type { FormState } from "@/actions/auth";
import { FormFeedback } from "@/components/form-feedback";
import { steady } from "@/lib/galmee/steady";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Rename a subject, change what it is out of, or remove it. The last two only while it has no marks. */
export function SubjectEditor({ id, name, maxMark, hasMarks }: { id: string; name: string; maxMark: number; hasMarks: boolean }) {
  const t = useTranslations("marks");
  const [editing, setEditing] = useState(false);
  const [state, save, saving] = useActionState(async (prev: FormState, data: FormData): Promise<FormState> => {
    const next = await editSubjectAction(prev, data).catch((): FormState => ({ error: "errorSave" }));
    if (next?.info) setEditing(false);
    return next;
  }, undefined);
  const [removed, remove, removing] = useActionState(steady(removeSubjectAction), undefined);

  if (!editing) {
    return (
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => setEditing(true)}>
        {t("subjectEdit")}
        <span className="sr-only">: {name}</span>
      </Button>
    );
  }
  return (
    <div className="grid gap-3 rounded-md border bg-card p-3">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => save(data));
        }}
      >
        <input type="hidden" name="id" value={id} />
        <div className="grid gap-2">
          <Label htmlFor={`subject-${id}`}>{t("subjectName")}</Label>
          <Input id={`subject-${id}`} name="name" defaultValue={name} maxLength={80} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`max-${id}`}>{t("maxMark")}</Label>
          <Input id={`max-${id}`} name="maxMark" inputMode="decimal" autoComplete="off" defaultValue={String(maxMark)} readOnly={hasMarks} required className="read-only:bg-muted read-only:text-muted-foreground" />
        </div>
        {hasMarks ? <p className="text-sm text-muted-foreground">{t("subjectHasMarks")}</p> : null}
        <FormFeedback state={state} t={t} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving} aria-busy={saving}>
            {t("subjectSave")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            {t("subjectCancel")}
          </Button>
        </div>
      </form>
      {hasMarks ? null : (
        <form action={remove} className="grid justify-items-start gap-2 border-t pt-3">
          <input type="hidden" name="id" value={id} />
          <Button type="submit" variant="outline" disabled={removing} aria-busy={removing}>
            {t("subjectRemove")}
          </Button>
          <FormFeedback state={removed} t={t} />
        </form>
      )}
    </div>
  );
}
