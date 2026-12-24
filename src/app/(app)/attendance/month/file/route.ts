import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatEthMonth } from "@/lib/galmee/eth-calendar";
import { HOLIDAY_NAMES } from "@/lib/galmee/holidays";
import { monthSheetRows, sheetHolidays, type MonthSheet, type SheetStatus } from "@/lib/month-sheet";
import { buildXlsx, type XlsxSheet } from "@/lib/xlsx";
import { getMonthSheet, monthsBack, sheetPeriod } from "@/server/dal/month-sheet";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

/** The attendance of a month as an Excel file: one class (`class=<id>`), or every class on its own sheet (`class=all`). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const [, classes, t, ta, locale] = await Promise.all([getSession(), listClasses(), getTranslations("monthSheet"), getTranslations("attendance"), getLocale() as Promise<Locale>]);
  const wanted = params.get("class");
  const chosen = wanted === "all" ? classes : classes.filter((c) => c.id === wanted);
  if (chosen.length === 0) return plain(ta("noClasses"), 404);
  const period = sheetPeriod(monthsBack(params.get("back")));
  const month = formatEthMonth(period.ethYear, period.ethMonth, locale);
  const short: Record<SheetStatus, string> = { present: t("pShort"), absent: t("aShort"), late: t("lShort"), excused: t("eShort") };
  const words = { roll: t("roll"), name: t("name"), there: t("there"), share: "%", present: ta("present"), absent: ta("absent"), late: ta("late"), excused: ta("excused") };

  const holidaysOf = (sheet: MonthSheet) => {
    const list = sheetHolidays(sheet, (code) => HOLIDAY_NAMES[code][locale]);
    return list ? t("holidays", { list }) : null;
  };
  const sheets: XlsxSheet[] = [];
  // One class after the other: a school may have thirty, each with a month of marks.
  for (const c of chosen) {
    const sheet = await getMonthSheet(c.id, period);
    if (sheet.rows.length > 0) sheets.push({ name: `${c.grade} ${c.section}`, rows: monthSheetRows(sheet, short, words, holidaysOf(sheet)) });
  }
  if (sheets.length === 0) return plain(t("empty"), 404);
  sheets.push({ name: month, rows: [[month], [t("fileLegend", short)]] });

  const stamp = `${period.ethYear}-${String(period.ethMonth).padStart(2, "0")}`;
  return new Response(buildXlsx(sheets).buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="attendance-${stamp}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
