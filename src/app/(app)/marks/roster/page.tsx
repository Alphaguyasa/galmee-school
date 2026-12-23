import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ClipboardList, Download } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { classRoster, termsWithMarks } from "@/lib/class-roster";
import { currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { getRosterData } from "@/server/dal/class-roster";
import { getSession } from "@/server/dal/session";
import { listClasses } from "@/server/dal/students";
import { rosterQuerySchema } from "@/server/validation";

/** The roster of a class as schools keep it on paper: every student with every subject, total, average and rank. */
export default async function ClassRosterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = rosterQuerySchema.parse(await searchParams);
  const [{ tenant, profile }, classes, t, tm] = await Promise.all([getSession(), listClasses(), getTranslations("classRoster"), getTranslations("marks")]);
  // Teachers see only their own subjects; the whole class is for the office.
  if (profile.role === "staff") redirect("/marks");
  const selected = classes.find((c) => c.id === query.class) ?? (query.class ? undefined : classes[0]);
  if (!selected) notFound();
  const { students, subjects, marks } = await getRosterData(selected);
  const terms = termsWithMarks(marks);
  const term = query.term;
  const roster = classRoster(students, subjects, marks, term ? [term] : terms);
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const show = (n: number | null) => (n === null ? "–" : num.format(n));
  const label = `${selected.grade} ${selected.section}`;
  const over = term ? tm("termN", { n: term }) : t("year");
  const href = (classId: string, n?: number) => `/marks/roster?class=${classId}${n ? `&term=${n}` : ""}`;
  const cell = "border border-foreground/60 px-1.5 py-1 text-center";
  const gaps = roster.rows.some((r) => r.missing > 0);

  return (
    <div className="grid grid-cols-1 gap-4">
      <Link href={`/marks?class=${selected.id}${term ? `&term=${term}` : ""}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {tm("backToMarks")}
      </Link>
      <div className="grid gap-1 print:hidden">
        <h1 className="text-2xl font-semibold">
          {t("title")} · {label}
        </h1>
        <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
      </div>
      <nav aria-label={tm("classes")} className="flex flex-wrap gap-2 print:hidden">
        {classes.map((c) => (
          <Link key={c.id} href={href(c.id, term)} prefetch={false} aria-current={c.id === selected.id ? "page" : undefined} className={cn(buttonVariants({ variant: c.id === selected.id ? "default" : "outline" }), "min-h-12")}>
            {c.grade} {c.section}
          </Link>
        ))}
      </nav>
      <nav aria-label={tm("term")} className="flex flex-wrap gap-2 print:hidden">
        {[undefined, 1, 2, 3, 4].map((n) => (
          <Link key={n ?? 0} href={href(selected.id, n)} prefetch={false} aria-current={n === term ? "page" : undefined} className={cn(buttonVariants({ variant: n === term ? "default" : "outline" }), "min-h-12")}>
            {n ? tm("termN", { n }) : t("year")}
          </Link>
        ))}
      </nav>
      {roster.ranked === 0 ? (
        <EmptyState icon={ClipboardList} message={t("none")} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintButton label={t("print")} />
            {[{ id: selected.id, label: t("file") }, ...(classes.length > 1 ? [{ id: "all", label: t("fileAll") }] : [])].map((f) => (
              // A plain link: the answer is a file, not a page.
              <a key={f.id} href={`/marks/roster/file?class=${f.id}`} download className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
                <Download className="size-5 shrink-0" aria-hidden />
                {f.label}
              </a>
            ))}
          </div>
          <div role="region" aria-label={t("title")} tabIndex={0} className="class-list-wide relative overflow-x-auto rounded-lg border bg-card p-3 print:overflow-visible print:border-0 print:p-0">
            <p className="flex flex-wrap justify-between gap-x-6 pb-2">
              <span className="font-bold">{tenant.name}</span>
              <span>
                {t("title")} · {label} · {over} · <span className="num">{currentSchoolYear()}</span>
              </span>
            </p>
            <table className="w-full border-collapse text-sm print:text-xs">
              <thead>
                <tr>
                  <th scope="col" className={cell}>{t("roll")}</th>
                  <th scope="col" className={cn(cell, "text-left")}>{t("name")}</th>
                  {subjects.map((s) => (
                    <th key={s.id} scope="col" className={cell}>
                      {s.name} <span className="num font-normal whitespace-nowrap">/{num.format(s.maxMark)}</span>
                    </th>
                  ))}
                  <th scope="col" className={cell}>{tm("total")}</th>
                  <th scope="col" className={cell}>{tm("average")}</th>
                  <th scope="col" className={cell}>{tm("rank")}</th>
                </tr>
              </thead>
              <tbody>
                {roster.rows.map((r) => (
                  <tr key={r.enrollmentId} className="break-inside-avoid">
                    <td className={cn(cell, "num")}>{r.rollNo ?? ""}</td>
                    <th scope="row" className={cn(cell, "text-left font-medium whitespace-nowrap")}>
                      {r.fullName}
                      {r.missing > 0 && r.total !== null ? " *" : ""}
                    </th>
                    {r.marks.map((m, i) => (
                      <td key={subjects[i].id} className={cn(cell, "num", m !== null && m < subjects[i].maxMark / 2 && "font-bold text-urgent")}>{show(m)}</td>
                    ))}
                    <td className={cn(cell, "num font-semibold")}>{show(r.total)}</td>
                    <td className={cn(cell, "num font-semibold")}>{show(r.average)}</td>
                    <td className={cn(cell, "num font-bold")}>{r.rank ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
              {/* A row group on paper, or it comes back at the foot of every page. */}
              <tfoot className="print:table-row-group">
                <tr className="break-inside-avoid">
                  <td className={cell} />
                  <th scope="row" className={cn(cell, "text-left")}>{t("classAverage")}</th>
                  {roster.averages.map((a, i) => (
                    <td key={subjects[i].id} className={cn(cell, "num font-semibold")}>{show(a)}</td>
                  ))}
                  <td className={cell} colSpan={3} />
                </tr>
              </tfoot>
            </table>
            {gaps ? <p className="pt-2 text-sm">{t("missingNote")}</p> : null}
            <div className="hidden grid-cols-2 gap-10 pt-12 text-sm print:grid">
              {[t("homeroom"), t("director")].map((who) => (
                <p key={who} className="border-t pt-1">
                  {who} · {t("signed")}
                </p>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
