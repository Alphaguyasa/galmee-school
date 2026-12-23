import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PrintButton } from "@/components/print-button";
import { classResults } from "@/lib/class-results";
import { currentSchoolYear } from "@/lib/school-year";
import { compareSections, WIDE_GAP } from "@/lib/section-compare";
import { cn } from "@/lib/utils";
import { listClassTermMarks, listSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";
import { marksQuerySchema } from "@/server/validation";

/** The sections of one grade side by side, per subject (owner/manager): the same lessons, how different are the marks? */
export default async function CompareSectionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = marksQuerySchema.parse(await searchParams);
  const [{ profile, tenant }, classes, t, tm] = await Promise.all([getSession(), listClasses(), getTranslations("compare"), getTranslations("marks")]);
  if (profile.role === "staff") redirect("/marks");
  const from = classes.find((c) => c.id === query.class);
  if (!from) notFound();
  const same = classes.filter((c) => c.grade === from.grade);
  const term = query.term ?? 1;
  const year = currentSchoolYear();
  const subjects = await listSubjects(from.grade);
  const sections = await Promise.all(
    same.map(async (c) => {
      const ids = (await listRegister({ year, classId: c.id })).map((r) => r.enrollmentId);
      return { classId: c.id, label: `${c.grade} ${c.section}`, results: classResults(subjects, await listClassTermMarks(term, ids), ids) };
    }),
  );
  const { rows, overall, overallGap } = compareSections(sections);
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const pct = (v: number | null) => (v === null ? "—" : `${num.format(v)}%`);
  const best = (values: (number | null)[]) => Math.max(...values.map((v) => v ?? -1));
  const cell = "border-b px-2 py-3 text-right";
  const line = (key: string, name: string, values: (number | null)[], gap: number | null, bold = false) => (
    <tr key={key} className={bold ? "font-bold" : undefined}>
      <th scope="row" className="border-b py-3 pr-2 text-left font-semibold break-words">{name}</th>
      {values.map((v, i) => (
        <td key={sections[i].classId} className={cn(cell, "num", v !== null && gap !== null && gap > 0 && v === best(values) && "font-bold text-money-in")}>{pct(v)}</td>
      ))}
      <td className={cn(cell, "num", gap !== null && gap >= WIDE_GAP ? "font-bold text-urgent" : "text-muted-foreground")}>{gap === null ? "—" : num.format(gap)}</td>
    </tr>
  );

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-4">
      <Link href={`/marks/results?class=${from.id}&term=${term}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {from.grade} {from.section}
      </Link>
      <div className="grid gap-1">
        <p className="hidden font-bold print:block">{tenant.name}</p>
        <h1 className="text-[1.5625rem] leading-tight font-bold">
          {t("title")} · {from.grade} · {tm("termN", { n: term })}
        </h1>
        <p className="text-muted-foreground">{t("intro", { points: WIDE_GAP })}</p>
      </div>
      <nav aria-label={tm("term")} className="flex flex-wrap gap-2 print:hidden">
        {[1, 2, 3, 4].map((n) => (
          <Link
            key={n}
            href={`/marks/compare?class=${from.id}&term=${n}`}
            aria-current={n === term ? "page" : undefined}
            className={cn("flex h-11 items-center rounded-md border px-4 text-sm font-semibold", n === term ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
          >
            {tm("termN", { n })}
          </Link>
        ))}
      </nav>
      {sections.length < 2 ? (
        <p>{t("one")}</p>
      ) : overall.every((v) => v === null) ? (
        <EmptyState icon={ClipboardList} message={t("empty")} />
      ) : (
        <>
          <PrintButton label={t("print")} />
          <div role="region" aria-label={t("title")} tabIndex={0} className="relative overflow-x-auto rounded-lg border bg-card px-3 print:overflow-visible print:border-0 print:p-0">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-b py-3 pr-2 text-left">{t("subject")}</th>
                  {sections.map((s) => (
                    <th key={s.classId} scope="col" className={cell}>
                      <Link href={`/marks/results?class=${s.classId}&term=${term}`} prefetch={false} className="inline-flex min-h-11 items-center whitespace-nowrap text-primary underline underline-offset-4 print:text-foreground print:no-underline">
                        {s.label}
                      </Link>
                    </th>
                  ))}
                  <th scope="col" className={cell}>{t("gap")}</th>
                </tr>
              </thead>
              <tbody>
                {line("all", t("all"), overall, overallGap, true)}
                {rows.map((r) => line(r.subjectId, r.name, r.averages, r.gap))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
