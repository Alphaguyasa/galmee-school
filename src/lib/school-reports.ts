/**
 * School's reports for the Galmee report screen: fees collected (receipts) and fees billed
 * against what has been paid on them. The kit fetches `from(view).select().gte().lt().order().limit()`;
 * here each "view" name is a small runner that does the real query and hands back flat rows.
 * RLS does the school filtering, as everywhere else.
 */

import {
  ethToIso,
  isoToEth,
  shiftDay,
  type EthLang,
  type PeriodDef,
} from "@/lib/galmee/eth-calendar";
import { dayOf, type ReportClient, type ReportDef, type ReportRow } from "@/lib/galmee/report";

export type Range = { from: string; to: string };
type RunnerResult = { data: ReportRow[] | null; error: { message: string } | null };
/** Runs one report query. `range` is null when the kit did not filter by date. */
export type SourceRunner = (range: Range | null, limit: number) => PromiseLike<RunnerResult>;

/** A ReportClient over named runners, so the kit's fetcher (cache, stale copy, row cap) is reused as is. */
export function runnerClient(runners: Record<string, SourceRunner>): ReportClient {
  return {
    from(view: string) {
      const run = runners[view];
      const range: Partial<Range> = {};
      const filter = {
        gte(_c: string, v: string) {
          range.from = v;
          return filter;
        },
        lt(_c: string, v: string) {
          range.to = v;
          return filter;
        },
        order() {
          return filter;
        },
        limit(n: number): PromiseLike<RunnerResult> {
          if (!run) return Promise.resolve({ data: null, error: { message: `unknown_report_source:${view}` } });
          const r = range.from && range.to ? { from: range.from, to: range.to } : null;
          return run(r, n);
        },
      };
      return { select: () => filter };
    },
    rpc(fn: string) {
      return { limit: () => Promise.resolve({ data: null, error: { message: `unknown_report_source:${fn}` } }) };
    },
  };
}

// ---- Terms and the school year -----------------------------------------------------------

/**
 * The four terms of the Ethiopian school year, three months each from Meskerem; the fourth
 * term also holds Pagume. Fee periods `YYYY-T1`..`YYYY-T4` follow the same months.
 */
export const TERM_START_MONTHS = [1, 4, 7, 10] as const;

/** The term (1-4) an Ethiopian month falls in. */
export function termOfMonth(month: number): 1 | 2 | 3 | 4 {
  if (month <= 3) return 1;
  if (month <= 6) return 2;
  if (month <= 9) return 3;
  return 4;
}

/** First and last Gregorian day of a term of an Ethiopian year. */
export function termDays(year: number, term: 1 | 2 | 3 | 4): { fromDay: string; toDay: string } {
  const fromDay = ethToIso({ year, month: TERM_START_MONTHS[term - 1], day: 1 });
  const next = term === 4 ? { year: year + 1, month: 1 } : { year, month: TERM_START_MONTHS[term] };
  return { fromDay, toDay: shiftDay(ethToIso({ ...next, day: 1 }), -1) };
}

const L = (en: string, am: string, om: string): Record<EthLang, string> => ({ en, am, om });

/** "This term" and "This school year" for the period picker. */
export const SCHOOL_PERIODS: PeriodDef[] = [
  {
    key: "term",
    label: L("This term", "ይህ ተርም", "Semistara kana"),
    resolve: (today) => {
      const e = isoToEth(today);
      return termDays(e.year, termOfMonth(e.month));
    },
  },
  {
    key: "schoolYear",
    label: L("This school year", "ይህ የትምህርት ዘመን", "Bara barnootaa kana"),
    resolve: (today) => {
      const { year } = isoToEth(today);
      return { fromDay: ethToIso({ year, month: 1, day: 1 }), toDay: shiftDay(ethToIso({ year: year + 1, month: 1, day: 1 }), -1) };
    },
  },
];

// ---- Fee periods inside a date range -------------------------------------------------------

/** The first Gregorian day of a fee period key (`2019-03`, `2019-T2`, `2019`), or null. */
export function periodStartDay(key: string): string | null {
  const m = /^(\d{4})(?:-(?:(0[1-9]|1[0-3])|T([1-4])))?$/.exec(key);
  if (!m) return null;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : m[3] ? TERM_START_MONTHS[Number(m[3]) - 1] : 1;
  return ethToIso({ year, month, day: 1 });
}

/** Most fee periods one report asks for (about five school years). */
export const MAX_PERIOD_KEYS = 100;

/**
 * Every fee period that starts between `fromDay` and `toDay` (both included, Gregorian days),
 * so "fees billed this term" means the months, terms and years whose billing starts in it.
 */
export function periodKeysStartingIn(fromDay: string, toDay: string): string[] {
  if (toDay < fromDay) return [];
  const keys: string[] = [];
  for (let year = isoToEth(fromDay).year; year <= isoToEth(toDay).year; year++) {
    const all = [
      String(year),
      ...Array.from({ length: 13 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`),
      ...[1, 2, 3, 4].map((t) => `${year}-T${t}`),
    ];
    for (const key of all) {
      const start = periodStartDay(key)!;
      if (start >= fromDay && start <= toDay) keys.push(key);
    }
    if (keys.length > MAX_PERIOD_KEYS) break;
  }
  return keys.slice(0, MAX_PERIOD_KEYS);
}

/** The Gregorian days (both included) of a kit range of UTC timestamps (`to` exclusive). */
export function rangeDays(range: Range): { fromDay: string; toDay: string } {
  return { fromDay: dayOf(range.from), toDay: shiftDay(dayOf(range.to), -1) };
}

// ---- Rows ----------------------------------------------------------------------------------

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

const classText = (grade: unknown, section: unknown) => [grade, section].filter((x) => x !== null && x !== undefined && x !== "").join(" ");

/** A fee receipt: when, its number, the student and class, which fee, how and how much. */
export function receiptRow(
  r: {
    receipt_id: string | null;
    receipt_no: unknown;
    created_at: string | null;
    amount: unknown;
    method: string | null;
    full_name: string | null;
    grade: unknown;
    section: unknown;
    description: string | null;
  },
  methodLabel: (method: string) => string = (m) => m,
): ReportRow {
  return {
    id: r.receipt_id ?? "",
    created_at: r.created_at ?? "",
    receipt_no: num(r.receipt_no),
    student: r.full_name ?? "",
    class: classText(r.grade, r.section),
    fee: r.description ?? "",
    method: methodLabel(r.method ?? ""),
    amount: num(r.amount),
    /** A line that takes a cancelled receipt out again (below zero) is not a receipt given. */
    given: num(r.amount) < 0 ? 0 : 1,
    cancelled: Math.max(0, -num(r.amount)),
  };
}

/** A fee billed to a student, with what has been paid on it so far and what is still owed. */
export function invoiceRow(
  r: {
    invoice_id: string | null;
    period_key: string | null;
    description: string | null;
    amount: unknown;
    paid: unknown;
    remaining: unknown;
    full_name: string | null;
    grade: unknown;
    section: unknown;
  },
  periodText: (key: string) => string = (k) => k,
  /** Taken off when the bill was made (0 for a full bill). */
  discount = 0,
): ReportRow {
  const key = r.period_key ?? "";
  return {
    id: r.invoice_id ?? "",
    created_at: periodStartDay(key) ?? "",
    period: periodText(key),
    student: r.full_name ?? "",
    class: classText(r.grade, r.section),
    fee: r.description ?? "",
    discount: num(discount),
    amount: num(r.amount),
    paid: num(r.paid),
    remaining: num(r.remaining),
  };
}

// ---- Report definitions --------------------------------------------------------------------

const STUDENT = { key: "student", label: L("Student", "ተማሪ", "Barataa") } as const;
const CLASS = { key: "class", label: L("Class", "ክፍል", "Kutaa") } as const;
const FEE = { key: "fee", label: L("Fee", "ክፍያ", "Kaffaltii") } as const;

export const SOURCES = { collected: "sc:fees_collected", billed: "sc:fees_billed" } as const;

export const SCHOOL_REPORTS: ReportDef[] = [
  {
    key: "collected",
    title: L("Fees collected", "የተሰበሰበ ክፍያ", "Kaffaltii walitti qabame"),
    source: { view: SOURCES.collected },
    tiles: [
      { key: "amount", label: L("Collected", "የተሰበሰበ", "Kan walitti qabame"), agg: "sum", col: "amount", money: true },
      { key: "count", label: L("Receipts", "ደረሰኞች", "Nagahee"), agg: "sum", col: "given" },
      { key: "cancelled", label: L("Cancelled", "የተሰረዘ", "Kan haqame"), agg: "sum", col: "cancelled", money: true },
    ],
    columns: [
      { key: "created_at", label: L("Date", "ቀን", "Guyyaa"), eth_date: true },
      { key: "receipt_no", label: L("Receipt no.", "ደረሰኝ ቁ.", "Lakk. nagahee") },
      STUDENT,
      CLASS,
      FEE,
      { key: "method", label: L("Paid by", "የተከፈለው በ", "Kan kaffalame") },
      { key: "amount", label: L("Amount", "መጠን", "Hanga"), money: true },
    ],
  },
  {
    key: "billed",
    title: L("Fees due and paid", "የሚከፈልና የተከፈለ", "Kan kaffalamuu qabuu fi kaffalame"),
    source: { view: SOURCES.billed },
    tiles: [
      { key: "amount", label: L("Billed", "የተጠየቀ", "Kan gaafatame"), agg: "sum", col: "amount", money: true },
      { key: "paid", label: L("Paid so far", "እስካሁን የተከፈለ", "Hanga ammaatti kaffalame"), agg: "sum", col: "paid", money: true },
      { key: "remaining", label: L("Still owed", "ያልተከፈለ", "Kan hafe"), agg: "sum", col: "remaining", money: true },
      { key: "discount", label: L("Discounts given", "የተሰጠ ቅናሽ", "Hir'isa kenname"), agg: "sum", col: "discount", money: true },
      { key: "count", label: L("Fees billed", "የተጠየቁ ክፍያዎች", "Kaffaltii gaafataman"), agg: "count" },
    ],
    columns: [
      { key: "period", label: L("For", "ለ", "Kan") },
      STUDENT,
      CLASS,
      FEE,
      { key: "discount", label: L("Discount", "ቅናሽ", "Hir'isa"), money: true },
      { key: "amount", label: L("Billed", "የተጠየቀ", "Kan gaafatame"), money: true },
      { key: "paid", label: L("Paid", "የተከፈለ", "Kaffalame"), money: true },
      { key: "remaining", label: L("Still owed", "ያልተከፈለ", "Kan hafe"), money: true },
    ],
  },
];
