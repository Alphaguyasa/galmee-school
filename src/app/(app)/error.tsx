"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/components/errors/use-report-error";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");
  useReportError(error);
  return (
    <div role="alert" className="grid max-w-md gap-3">
      <p>{t("load")}</p>
      <Button onClick={reset}>{tCommon("retry")}</Button>
    </div>
  );
}
