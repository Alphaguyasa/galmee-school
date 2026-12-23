"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { resetDemo } from "@/actions/demo";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/** Owner of the demo school: put it back to the sample school before the next visit (two taps). */
export function DemoReset() {
  const t = useTranslations("demo");
  const [state, formAction, pending] = useActionState(steady(resetDemo), undefined);
  const [asking, setAsking] = useState(false);

  return (
    <section aria-labelledby="demo-reset-title" className="grid gap-3 rounded-md border border-dashed bg-card p-4">
      <h2 id="demo-reset-title" className="text-lg font-bold">
        {t("title")}
      </h2>
      <p className="text-sm">{t("body")}</p>
      {asking ? (
        <form action={formAction} className="grid gap-3">
          <input type="hidden" name="confirm" value="reset" />
          <p role="status" className="font-semibold">
            {t("ask")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg" variant="destructive" disabled={pending} aria-busy={pending} className="min-h-12">
              <RotateCcw className="size-4" aria-hidden />
              {pending ? t("working") : t("confirm")}
            </Button>
            <Button type="button" size="lg" variant="outline" disabled={pending} className="min-h-12" onClick={() => setAsking(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" size="lg" variant="outline" className="min-h-12 justify-self-start" onClick={() => setAsking(true)}>
          <RotateCcw className="size-4" aria-hidden />
          {t("start")}
        </Button>
      )}
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(`error_${state.error}`)}
        </p>
      ) : null}
    </section>
  );
}
