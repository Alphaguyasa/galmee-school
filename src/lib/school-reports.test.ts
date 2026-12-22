import { describe, expect, it } from "vitest";
import { createReportFetcher, tileValue } from "@/lib/galmee/report";
import { extraPeriod } from "@/lib/galmee/eth-calendar";
import { resolveChoice } from "@/lib/galmee/period-picker";
import {
  invoiceRow,
  MAX_PERIOD_KEYS,
  periodKeysStartingIn,
  periodStartDay,
  rangeDays,
  receiptRow,
  runnerClient,
  SCHOOL_PERIODS,
  SCHOOL_REPORTS,
  SOURCES,
  termDays,
  termOfMonth,
} from "./school-reports";

describe("terms", () => {
  it("splits the school year into four terms from Meskerem, Pagume in the fourth", () => {
    expect([1, 3, 4, 6, 7, 9, 10, 12, 13].map(termOfMonth)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 4]);
  });

  it("gives exact Gregorian days for each term of 2019 E.C.", () => {
    expect(termDays(2019, 1)).toEqual({ fromDay: "2026-09-11", toDay: "2026-12-09" });
    expect(termDays(2019, 2)).toEqual({ fromDay: "2026-12-10", toDay: "2027-03-09" });
    // 2019 E.C. has six Pagume days, so the next school year starts on 12 September.
    expect(termDays(2019, 4).toDay).toBe("2027-09-11");
  });

  it("offers this term and this school year as periods for today", () => {
    const term = extraPeriod(SCHOOL_PERIODS[0], "2026-12-06");
    expect([term.fromDay, term.toDay]).toEqual(["2026-09-11", "2026-12-09"]);
    const year = extraPeriod(SCHOOL_PERIODS[1], "2026-12-06");
    expect([year.fromDay, year.toDay]).toEqual(["2026-09-11", "2027-09-11"]);
    const picked = resolveChoice({ kind: "extra", key: "term" }, "2026-12-10", "en", SCHOOL_PERIODS);
    expect(picked.fromDay).toBe("2026-12-10");
  });
});

describe("fee periods in a range", () => {
  it("knows where each kind of fee period starts", () => {
    expect(periodStartDay("2019")).toBe("2026-09-11");
    expect(periodStartDay("2019-01")).toBe("2026-09-11");
    expect(periodStartDay("2019-T2")).toBe("2026-12-10");
    expect(periodStartDay("2019-13")).toBe("2027-09-06");
    expect(periodStartDay("2019-14")).toBeNull();
    expect(periodStartDay("x")).toBeNull();
  });

  it("lists the year, month and term that start in the first term", () => {
    expect(periodKeysStartingIn("2026-09-11", "2026-12-09")).toEqual(["2019", "2019-01", "2019-02", "2019-03", "2019-T1"]);
  });

  it("lists only what starts inside the range", () => {
    expect(periodKeysStartingIn("2026-12-06", "2026-12-12")).toEqual(["2019-04", "2019-T2"]);
    expect(periodKeysStartingIn("2026-12-11", "2026-12-12")).toEqual([]);
    expect(periodKeysStartingIn("2026-12-12", "2026-12-11")).toEqual([]);
  });

  it("caps very long ranges", () => {
    expect(periodKeysStartingIn("2010-01-01", "2030-01-01")).toHaveLength(MAX_PERIOD_KEYS);
  });

  it("turns the kit's timestamps back into Addis days", () => {
    expect(rangeDays({ from: "2026-09-10T21:00:00.000Z", to: "2026-12-09T21:00:00.000Z" })).toEqual({
      fromDay: "2026-09-11",
      toDay: "2026-12-09",
    });
  });
});

describe("rows", () => {
  it("flattens a receipt", () => {
    const row = receiptRow(
      { receipt_id: "r1", receipt_no: "12", created_at: "2026-12-06T07:00:00Z", amount: "450.00", method: "telebirr", full_name: "Abel T", grade: "3", section: "A", description: "Tuition" },
      (m) => m.toUpperCase(),
    );
    expect(row).toMatchObject({ receipt_no: 12, amount: 450, method: "TELEBIRR", class: "3 A", student: "Abel T" });
  });

  it("flattens an invoice with paid and still owed", () => {
    const row = invoiceRow(
      { invoice_id: "i1", period_key: "2019-T2", description: "Tuition", amount: "900", paid: "300", remaining: "600", full_name: "Hana", grade: "KG", section: null },
      (k) => `term ${k}`,
    );
    expect(row).toMatchObject({ period: "term 2019-T2", created_at: "2026-12-10", amount: 900, paid: 300, remaining: 600, class: "KG" });
  });
});

describe("report wiring", () => {
  const rows = [
    invoiceRow({ invoice_id: "a", period_key: "2019-03", description: "Tuition", amount: 500, paid: 500, remaining: 0, full_name: "A", grade: "1", section: "A" }),
    invoiceRow({ invoice_id: "b", period_key: "2019-03", description: "Tuition", amount: 500, paid: 200, remaining: 300, full_name: "B", grade: "1", section: "A" }),
  ];

  it("totals billed, paid, still owed and the discounts taken off", () => {
    const [first, ...rest] = rows;
    const withDiscount = [{ ...first, discount: 120 }, ...rest];
    const billed = SCHOOL_REPORTS.find((d) => d.key === "billed")!;
    const tiles = Object.fromEntries(billed.tiles.map((t) => [t.key, tileValue(t, withDiscount)]));
    expect(tiles).toEqual({ amount: 1000, paid: 700, remaining: 300, discount: 120, count: 2 });
  });

  it("hands the period to the right runner through the kit's fetcher", async () => {
    const seen: unknown[] = [];
    const client = runnerClient({
      [SOURCES.billed]: async (range, limit) => {
        seen.push(range, limit);
        return { data: rows, error: null };
      },
    });
    const fetch = createReportFetcher(client);
    const billed = SCHOOL_REPORTS.find((d) => d.key === "billed")!;
    const r = await fetch(billed, { from: "2026-09-10T21:00:00.000Z", to: "2026-12-09T21:00:00.000Z" });
    expect(r.rows).toHaveLength(2);
    expect(seen).toEqual([{ from: "2026-09-10T21:00:00.000Z", to: "2026-12-09T21:00:00.000Z" }, 10_001]);
    const collected = SCHOOL_REPORTS.find((d) => d.key === "collected")!;
    await expect(fetch(collected, { from: "a", to: "b" })).rejects.toThrow("unknown_report_source");
  });
});
