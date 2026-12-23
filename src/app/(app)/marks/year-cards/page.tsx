import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Square } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { termsWithMarks, yearCards } from "@/lib/class-roster";
import { currentSchoolYear } from "@/lib/school-year";
import { getRosterData } from "@/server/dal/class-roster";
import { getSession } from "@/server/dal/session";
import { countAbsences, listClasses } from "@/server/dal/students";
import { marksQuerySchema } from "@/server/validation";

/** The report card of the whole year: every term side by side, average, rank and days absent; conduct and the decision are written by hand. */
export default async function YearCardsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = marksQuerySchema.parse(await searchParams);
  const [{ tenant }, classes, t, tm, tr] = await Promise.all([getSession(), listClasses(), getTranslations("yearCards"), getTranslations("marks"), getTranslations("classRoster")]);
  const selected = classes.find((c) => c.id === query.class);
  if (!selected) notFound();
  const { students, subjects, marks } = await getRosterData(selected);
  const terms = termsWithMarks(marks);
  const { cards, ranked } = yearCards(students, subjects, marks, terms);
  const absences = await countAbsences(students.map((s) => s.enrollmentId));
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const show = (n: number | null) => (n === null ? "–" : num.format(n));
  const label = `${selected.grade} ${selected.section}`;
  const year = currentSchoolYear();
  const right = "num py-2 pl-2 text-right";

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-4">
      <Link href={`/marks/report-cards?class=${selected.id}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("termLink")}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold">
            {t("title")} · {label}
          </h1>
          <p className="text-muted-foreground">{t("intro")}</p>
        </div>
        {ranked > 0 ? <PrintButton label={tm("printCards")} /> : null}
      </div>
      {ranked === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{tr("none")}</p>
      ) : (
        cards.map((c) => (
          <article key={c.enrollmentId} className="grid grid-cols-1 gap-3 break-after-page border-l-2 border-margin bg-card p-4 print:border-l-0 print:p-0 print:last:break-after-auto">
            <header className="grid gap-1">
              <p className="text-sm text-muted-foreground">{tenant.name}</p>
              <h2 className="text-xl font-bold">{c.fullName}</h2>
              <p className="num text-sm">
                {label} · {year}
                {c.rollNo ? ` · ${tr("roll")} ${c.rollNo}` : ""}
                {c.studentNo ? ` · ${c.studentNo}` : ""}
              </p>
            </header>
            <div role="region" aria-label={`${t("title")}: ${c.fullName}`} tabIndex={0} className="relative overflow-x-auto print:overflow-visible">
              <table className="w-full border-t text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 font-medium">{tm("subject")}</th>
                    <th scope="col" className="py-2 pl-2 text-right font-medium">{tm("maxMark")}</th>
                    {terms.map((n) => (
                      <th key={n} scope="col" className="py-2 pl-2 text-right font-medium">{tm("termN", { n })}</th>
                    ))}
                    <th scope="col" className="py-2 pl-2 text-right font-medium">{tr("year")}</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((s, i) => (
                    <tr key={s.id} className="border-b">
                      <th scope="row" className="py-2 text-left font-medium">{s.name}</th>
                      <td className={`${right} text-muted-foreground`}>{num.format(s.maxMark)}</td>
                      {c.subjects[i].marks.map((m, k) => (
                        <td key={terms[k]} className={right}>{show(m)}</td>
                      ))}
                      <td className={`${right} font-semibold`}>{show(c.subjects[i].average)}</td>
                    </tr>
                  ))}
                  {(["total", "average", "rank"] as const).map((k) => (
                    <tr key={k} className="border-b bg-muted/50 print:bg-transparent">
                      <th scope="row" className="py-2 text-left font-semibold" colSpan={2}>{tm(k)}</th>
                      {c.terms.map((v, i) => (
                        <td key={terms[i]} className={`${right} font-semibold`}>{show(v[k])}</td>
                      ))}
                      <td className={`${right} font-bold`}>{k === "rank" && c.year.rank ? tm("rankOf", { rank: c.year.rank, size: ranked }) : show(c.year[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {c.missing > 0 ? <p className="text-sm">{t("missing")}</p> : null}
            <dl className="num grid grid-cols-2 gap-2 text-sm">
              {(["absent", "late"] as const).map((k) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{t(k)}</dt>
                  <dd className="text-lg font-bold">{absences[c.enrollmentId]?.[k] ?? 0}</dd>
                </div>
              ))}
            </dl>
            <div className="grid gap-4 pt-2 text-sm">
              <p className="flex items-end gap-2">
                {t("conduct")}
                <span className="h-5 flex-1 border-b" aria-hidden />
              </p>
              <p className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <span className="font-semibold">{t("decision")}</span>
                {[t("promoted"), t("repeats")].map((d) => (
                  <span key={d} className="flex items-center gap-1.5">
                    <Square className="size-4" aria-hidden />
                    {d}
                  </span>
                ))}
              </p>
            </div>
            <p className="grid grid-cols-3 gap-6 pt-8 text-xs text-muted-foreground">
              {[tm("teacherSignature"), tr("director"), tm("parentSignature")].map((who) => (
                <span key={who} className="border-t pt-1">{who}</span>
              ))}
            </p>
          </article>
        ))
      )}
    </div>
  );
}
