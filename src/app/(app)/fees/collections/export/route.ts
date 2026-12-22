import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { collectionWindow, toCsv } from "@/lib/collections";
import { formatEthiopianDate, parseGregorian } from "@/lib/ethiopian-date";
import { payMethodKey } from "@/lib/pay-method";
import { listCollections } from "@/server/dal/fees";
import { getActiveRole, getUserId } from "@/server/dal/session";
import { collectionsQuerySchema } from "@/server/validation";

/** Fee receipts of today or this Ethiopian month as CSV (owner and manager only). */
export async function GET(request: Request) {
  const userId = await getUserId();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const role = await getActiveRole();
  if (role !== "owner" && role !== "manager") {
    return new Response("Forbidden", { status: 403 });
  }

  const { range } = collectionsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  const { from, to } = collectionWindow(range);
  const [rows, t, locale] = await Promise.all([
    listCollections(from, to),
    getTranslations("fees"),
    getLocale() as Promise<Locale>,
  ]);

  const csv = toCsv([
    [t("csvReceiptNo"), t("date"), t("csvGregorian"), t("student"), t("classLabel"), t("forFee"), t("method"), t("csvAmount")],
    ...rows.map((r) => [
      r.receiptNo,
      formatEthiopianDate(r.createdAt, locale, { withEra: false }),
      r.createdAt,
      r.fullName,
      r.classLabel,
      r.cancelReason === null ? r.description : `${r.description} (${t("cancelled")}: ${r.cancelReason})`,
      t(payMethodKey(r.method)),
      // As a number when below zero: text that starts with "-" is made harmless and would no longer add up.
      r.amount < 0 ? r.amount : r.amount.toFixed(2),
    ]),
  ]);
  const { year, month, day: d } = parseGregorian(from);
  const day = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="collections-${range}-${day}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
