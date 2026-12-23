import { getTranslations } from "next-intl/server";
import { classRoster, rosterSheet, termsWithMarks } from "@/lib/class-roster";
import { currentSchoolYear } from "@/lib/school-year";
import { buildXlsx, type XlsxSheet } from "@/lib/xlsx";
import { getRosterData } from "@/server/dal/class-roster";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";
import { rosterQuerySchema } from "@/server/validation";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

/** The roster as an Excel file: one class with a sheet for the year and one per term, or every class with its year (`class=all`). */
export async function GET(request: Request) {
  const query = rosterQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  const [{ profile }, classes, t, tm] = await Promise.all([getSession(), listClasses(), getTranslations("classRoster"), getTranslations("marks")]);
  // Teachers see only their own subjects; the whole class is for the office.
  if (profile.role === "staff") return plain(tm("errorRole"), 403);
  const all = query.class === "all";
  const chosen = all ? classes : classes.filter((c) => c.id === query.class);
  if (chosen.length === 0) return plain(tm("noClasses"), 404);
  const words = { roll: t("roll"), name: t("name"), studentNo: t("studentNo"), total: tm("total"), average: tm("average"), rank: tm("rank"), missing: t("missing"), classAverage: t("classAverage") };
  const year = currentSchoolYear();

  const sheets: XlsxSheet[] = [];
  for (const c of chosen) {
    const label = `${c.grade} ${c.section}`;
    const { students, subjects, marks } = await getRosterData(c);
    const terms = termsWithMarks(marks);
    if (terms.length === 0) continue;
    const sheet = (name: string, over: number[], what: string) => sheets.push({ name, rows: rosterSheet(`${label} · ${what} · ${year}`, subjects, classRoster(students, subjects, marks, over), words) });
    sheet(all ? label : t("year"), terms, t("year"));
    if (!all) for (const n of terms) sheet(tm("termN", { n }), [n], tm("termN", { n }));
  }
  if (sheets.length === 0) return plain(t("none"), 404);

  return new Response(buildXlsx(sheets).buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="roster-${year}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
