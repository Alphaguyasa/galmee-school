"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/actions/auth";
import { hideClassAction, renameClassAction } from "@/actions/students";
import { FormFeedback } from "@/components/form-feedback";
import { steady } from "@/lib/galmee/steady";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** One class: its size, a new name for it, or hide it while it has no students. */
export function ClassRow({ id, grade, section, students }: { id: string; grade: string; section: string; students: number }) {
  const t = useTranslations("students");
  const [editing, setEditing] = useState(false);
  const [state, save, saving] = useActionState(async (prev: FormState, data: FormData): Promise<FormState> => {
    const next = await renameClassAction(prev, data).catch((): FormState => ({ error: "errorSave" }));
    if (next?.info) setEditing(false);
    return next;
  }, undefined);
  const [hidden, hide, hiding] = useActionState(steady(hideClassAction), undefined);
  const name = `${grade} ${section}`;

  return (
    <li className="grid grid-cols-[2.75rem_minmax(0,1fr)] border-b">
      <span className="border-r-2 border-margin" aria-hidden />
      <div className="grid gap-3 py-2 pl-3">
        <div className="flex min-h-12 items-center justify-between gap-3">
          <span className="grid min-w-0">
            <span className="font-semibold break-words">{name}</span>
            <span className="text-sm text-muted-foreground">{t("count", { count: students })}</span>
          </span>
          {editing ? null : (
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>
              {t("classEdit")}
              <span className="sr-only">: {name}</span>
            </Button>
          )}
        </div>
        {editing ? (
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
              <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-end gap-3">
                <div className="grid gap-2">
                  <Label htmlFor={`grade-${id}`}>{t("grade")}</Label>
                  <Input id={`grade-${id}`} name="grade" defaultValue={grade} maxLength={30} required />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`section-${id}`}>{t("section")}</Label>
                  <Input id={`section-${id}`} name="section" defaultValue={section} maxLength={10} required />
                </div>
              </div>
              {state?.error ? <FormFeedback state={state} t={t} /> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving} aria-busy={saving}>
                  {t("classSave")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                  {t("classCancel")}
                </Button>
              </div>
            </form>
            {students > 0 ? (
              <p className="border-t pt-3 text-sm text-muted-foreground">{t("classHasStudents")}</p>
            ) : (
              <form action={hide} className="grid justify-items-start gap-2 border-t pt-3">
                <input type="hidden" name="id" value={id} />
                <p className="text-sm text-muted-foreground">{t("classHideHint")}</p>
                <Button type="submit" variant="outline" disabled={hiding} aria-busy={hiding}>
                  {t("classHide")}
                </Button>
                {hidden?.error ? <FormFeedback state={hidden} t={t} /> : null}
              </form>
            )}
          </div>
        ) : state?.info ? (
          <FormFeedback state={state} t={t} />
        ) : null}
      </div>
    </li>
  );
}
