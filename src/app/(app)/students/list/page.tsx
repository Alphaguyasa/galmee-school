import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { COLUMN_CHOICES, listColumns } from "@/lib/class-list";
import { currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";

/** A class's names in roll order with empty columns, for a teacher's paper register, book list or signatures. */
export default async function ClassListPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, session, classes, t] = await Promise.all([searchParams, getSession(), listClasses(), getTranslations("classList")]);
  const selected = classes.find((c) => c.id === sp.class) ?? classes[0];
  const cols = listColumns(sp.cols);
  const year = currentSchoolYear();
  const rows = selected ? await listRegister({ year, classId: selected.id }) : [];
  const href = (classId: string, n: number) => `/students/list?class=${classId}&cols=${n}`;

  return (
    <div className="grid grid-cols-1 gap-4">
      <Link href={selected ? `/students?class=${selected.id}` : "/students"} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1 print:hidden">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {!selected ? (
        <p>{t("noClasses")}</p>
      ) : (
        <>
          <Choices label={t("class")} items={classes.map((c) => ({ key: c.id, href: href(c.id, cols), label: `${c.grade} ${c.section}`, on: c.id === selected.id }))} />
          <Choices label={t("columns")} items={COLUMN_CHOICES.map((n) => ({ key: String(n), href: href(selected.id, n), label: n === 0 ? t("noColumns") : String(n), on: n === cols }))} />
          {rows.length === 0 ? (
            <p>{t("empty")}</p>
          ) : (
            <>
              <PrintButton label={t("print")} />
              <div role="region" aria-label={t("title")} tabIndex={0} className={cn("overflow-x-auto rounded-lg border bg-card p-3 print:overflow-visible print:border-0 print:p-0", cols > 10 && "class-list-wide")}>
                <p className="flex flex-wrap justify-between gap-x-6 pb-2">
                  <span className="font-bold">{session.tenant.name}</span>
                  <span className="num">
                    {selected.grade} {selected.section} · {year} · {t("count", { count: rows.length })}
                  </span>
                </p>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="w-8 border border-foreground/60 px-1 py-1.5">{t("roll")}</th>
                      <th scope="col" className="border border-foreground/60 px-2 py-1.5 text-left">{t("name")}</th>
                      {Array.from({ length: cols }, (_, i) => (
                        <td key={i} className="min-w-6 border border-foreground/60" />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.enrollmentId} className="break-inside-avoid">
                        <td className="num border border-foreground/60 px-1 py-1.5 text-center">{r.rollNo ?? ""}</td>
                        <th scope="row" className="border border-foreground/60 px-2 py-1.5 text-left font-medium whitespace-nowrap">{r.fullName}</th>
                        {Array.from({ length: cols }, (_, i) => (
                          <td key={i} className="border border-foreground/60" />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Choices({ label, items }: { label: string; items: { key: string; href: string; label: string; on: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 print:hidden">
      <span aria-hidden className="text-sm font-semibold">{label}</span>
      {items.map((i) => (
        <Link key={i.key} href={i.href} aria-current={i.on ? "page" : undefined} className={cn(buttonVariants({ variant: i.on ? "default" : "outline" }), "min-h-12 min-w-12")}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
