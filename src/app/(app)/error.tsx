"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/components/errors/use-report-error";

/** `retry` asks the server again; `reset` alone would only draw the same failure once more. */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");
  useReportError(error);
  return (
    <div role="alert" className="grid max-w-md gap-3">
      <h1 className="text-lg font-bold">{t("load")}</h1>
      <Button onClick={retry}>{tCommon("retry")}</Button>
    </div>
  );
}
