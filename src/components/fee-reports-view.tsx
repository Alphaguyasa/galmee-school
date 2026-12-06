"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ExportCsvButton } from "@/components/galmee/export-csv-button";
import { ReportScreen } from "@/components/galmee/report-screen";
import type { Locale } from "@/i18n/config";
import { periodLabel } from "@/lib/fee-period";
import { createReportFetcher } from "@/lib/galmee/report";
import { payMethodKey } from "@/lib/pay-method";
import {
  invoiceRow,
  periodKeysStartingIn,
  rangeDays,
  receiptRow,
  runnerClient,
  SCHOOL_PERIODS,
  SCHOOL_REPORTS,
  SOURCES,
  type SourceRunner,
} from "@/lib/school-reports";
import { createClient } from "@/lib/supabase/client";

const fail = (message: string) => ({ data: null, error: { message } });

/**
 * Fees collected and fees billed against what has been paid, over the Galmee period picker
 * (today, week, Ethiopian month, this term, this school year, any range). Rows come straight
 * from Supabase with the user's session (RLS keeps them to this school); offline, the last
 * loaded copy shows with a "saved copy" badge.
 */
export function FeeReportsView({ lang, today }: { lang: Locale; today: string }) {
  const t = useTranslations("fees");
  const fetcher = useMemo(() => {
    const supabase = createClient();
    const termLabel = (n: number) => t("term", { n });
    const runners: Record<string, SourceRunner> = {
      [SOURCES.collected]: async (range, limit) => {
        if (!range) return fail("range_required");
        const { data, error } = await supabase
          .from("sc_receipt_details")
          .select("receipt_id, receipt_no, created_at, amount, method, full_name, grade, section, description")
          .gte("created_at", range.from)
          .lt("created_at", range.to)
          .order("created_at")
          .limit(limit);
        return error ? fail(error.message) : { data: data.map((r) => receiptRow(r, (m) => t(payMethodKey(m)))), error: null };
      },
      [SOURCES.billed]: async (range, limit) => {
        if (!range) return fail("range_required");
        const { fromDay, toDay } = rangeDays(range);
        const keys = periodKeysStartingIn(fromDay, toDay);
        if (keys.length === 0) return { data: [], error: null };
        const { data, error } = await supabase
          .from("sc_invoice_register")
          .select("invoice_id, period_key, description, amount, paid, remaining, full_name, grade, section")
          .in("period_key", keys)
          .order("period_key")
          .order("grade")
          .order("section")
          .order("roll_no")
          .limit(limit);
        return error
          ? fail(error.message)
          : { data: data.map((r) => invoiceRow(r, (k) => periodLabel(k, lang, termLabel))), error: null };
      },
    };
    return createReportFetcher(runnerClient(runners));
  }, [t, lang]);

  return (
    <ReportScreen
      defs={SCHOOL_REPORTS}
      extras={SCHOOL_PERIODS}
      lang={lang}
      today={today}
      fetcher={fetcher}
      actions={({ def, period, rows }) => <ExportCsvButton def={def} period={period} rows={rows} lang={lang} filenameBase="galmee-school" />}
    />
  );
}
