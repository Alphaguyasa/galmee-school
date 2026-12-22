"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ExportCsvButton } from "@/components/galmee/export-csv-button";
import { ReportScreen } from "@/components/galmee/report-screen";
import type { Locale } from "@/i18n/config";
import { periodLabel } from "@/lib/fee-period";
import { createReportFetcher, type ReportRow } from "@/lib/galmee/report";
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
import type { SupabaseClient } from "@supabase/supabase-js";
import { CANCELLATION_COLUMNS, type CancellationRow } from "@/lib/receipt-cancel";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/client";

const fail = (message: string) => ({ data: null, error: { message } });

/** Reads up to `limit` rows page by page: one answer holds at most 1000, so "too many" would never be noticed. */
async function paged<T, R>(page: Parameters<typeof readPages<T>>[0], limit: number, row: (r: T) => R) {
  try {
    return { data: (await readPages(page, limit)).rows.map(row), error: null };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "report_failed");
  }
}

/**
 * Fees collected and fees billed against what has been paid, over the Galmee period picker
 * (today, week, Ethiopian month, this term, this school year, any range). Rows come straight
 * from Supabase with the user's session (RLS keeps them to this school); offline, the last
 * loaded copy shows with a "saved copy" badge.
 */
export function FeeReportsView({ lang, today, hasCancellations }: { lang: Locale; today: string; /** Whether this database can cancel a receipt. */ hasCancellations: boolean }) {
  const t = useTranslations("fees");
  const fetcher = useMemo(() => {
    const supabase = createClient();
    const termLabel = (n: number) => t("term", { n });
    const runners: Record<string, SourceRunner> = {
      [SOURCES.collected]: async (range, limit) => {
        if (!range) return fail("range_required");
        const given = await paged(
          (from, to) =>
            supabase
              .from("sc_receipt_details")
              .select("receipt_id, receipt_no, created_at, amount, method, full_name, grade, section, description")
              .gte("created_at", range.from)
              .lt("created_at", range.to)
              .order("created_at")
              .order("receipt_id")
              .range(from, to),
          limit,
          (r) => receiptRow(r, (m) => t(payMethodKey(m))),
        );
        if (!given.data || !hasCancellations) return given;
        // A cancelled receipt is taken out again on the day it was cancelled, on a line of its own.
        const cancelled = await paged<CancellationRow, ReportRow>(
          async (from, to) => {
            const { data, error } = await (supabase as unknown as SupabaseClient)
              .from("sc_cancellation_details")
              .select(CANCELLATION_COLUMNS)
              .gte("created_at", range.from)
              .lt("created_at", range.to)
              .order("created_at")
              .order("receipt_id")
              .range(from, to);
            return { data: data as unknown as CancellationRow[] | null, error };
          },
          limit,
          (r) => receiptRow({ ...r, receipt_id: `${r.receipt_id}-x`, amount: -Number(r.amount), description: `${t("cancelled")}: ${r.reason}` }, (m) => t(payMethodKey(m))),
        );
        if (!cancelled.data) return cancelled;
        return { data: [...given.data, ...cancelled.data].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), error: null };
      },
      [SOURCES.billed]: async (range, limit) => {
        if (!range) return fail("range_required");
        const { fromDay, toDay } = rangeDays(range);
        const keys = periodKeysStartingIn(fromDay, toDay);
        if (keys.length === 0) return { data: [], error: null };
        // Discounts are kept on the bill itself, not in the register; only discounted bills are read.
        const off = await paged<{ id: string; discount_amount: number | string }, [string, number]>(
          (from, to) =>
            (supabase as unknown as SupabaseClient)
              .from("sc_fee_invoices")
              .select("id, discount_amount")
              .in("period_key", keys)
              .gt("discount_amount", 0)
              .order("id")
              .range(from, to),
          limit,
          (d) => [d.id, Number(d.discount_amount)],
        );
        if (!off.data) return off;
        const discountOf = new Map(off.data);
        return paged(
          (from, to) =>
            supabase
              .from("sc_invoice_register")
              .select("invoice_id, period_key, description, amount, paid, remaining, full_name, grade, section")
              .in("period_key", keys)
              .order("period_key")
              .order("grade")
              .order("section")
              .order("roll_no")
              .order("invoice_id")
              .range(from, to),
          limit,
          (r) => invoiceRow(r, (k) => periodLabel(k, lang, termLabel), discountOf.get(r.invoice_id)),
        );
      },
    };
    return createReportFetcher(runnerClient(runners));
  }, [t, lang, hasCancellations]);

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
