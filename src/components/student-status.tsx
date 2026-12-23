"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { setStudentStatusAction } from "@/actions/students";
import { KeptForm } from "@/components/galmee/kept-form";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/** "Left the school" with one question first, or back again. */
export function StudentStatus({ studentId, name, left }: { studentId: string; name: string; left: boolean }) {
  const t = useTranslations("students");
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useActionState(steady(setStudentStatusAction), undefined);

  return (
    <KeptForm action={action} className="grid justify-items-start gap-3 border-t pt-4">
      <input type="hidden" name="student" value={studentId} />
      <input type="hidden" name="status" value={left ? "active" : "left"} />
      <p className="text-sm text-muted-foreground">{t(left ? "backHint" : "leftHint")}</p>
      {left ? (
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("markBack")}
        </Button>
      ) : asking ? (
        <div className="grid gap-2">
          <p className="font-semibold break-words">{t("leftConfirm", { name })}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
              {t("leftYes")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setAsking(false)}>
              {t("leftNo")}
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" onClick={() => setAsking(true)}>
          {t("markLeft")}
        </Button>
      )}
      <FormFeedback state={state} t={t} />
    </KeptForm>
  );
}
