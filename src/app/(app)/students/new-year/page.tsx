import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { NewYearForm, type NewYearClass } from "@/components/new-year-form";
import { parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { defaultFromYear, suggestMoves } from "@/lib/promotion";
import { cn } from "@/lib/utils";
import { getSession } from "@/server/dal/session";
import { listClasses, listYearRoster } from "@/server/dal/students";

/** Owner/manager: move the whole school into the next school year. */
export default async function NewYearPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ profile }, classes, t] = await Promise.all([getSession(), listClasses(), getTranslations("newYear")]);
  if (profile.role === "staff") notFound();

  const today = toEthiopian(parseGregorian(new Date()));
  const years = [today.year - 1, today.year];
  const asked = z.coerce.number().int().safeParse((await searchParams).from);
  const fromYear = asked.success && years.includes(asked.data) ? asked.data : defaultFromYear(today.year, today.month);

  const roster = await listYearRoster(fromYear);
  const byClass = new Map<string, NewYearClass["students"]>();
  for (const r of roster) byClass.set(r.classId, [...(byClass.get(r.classId) ?? []), { enrollmentId: r.enrollmentId, rollNo: r.rollNo, fullName: r.fullName }]);
  for (const list of byClass.values()) list.sort((a, b) => (a.rollNo ?? 1e9) - (b.rollNo ?? 1e9) || a.fullName.localeCompare(b.fullName));
  const withStudents: NewYearClass[] = classes.filter((c) => byClass.has(c.id)).map((c) => ({ ...c, students: byClass.get(c.id)! }));

  return (
    <div className="grid max-w-2xl gap-4">
      <Link href="/students" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>

      <nav aria-label={t("yearLabel")} className="grid grid-cols-2 gap-1 rounded-md border bg-card p-1 sm:max-w-sm">
        {years.map((y) => (
          <Link
            key={y}
            href={`/students/new-year?from=${y}`}
            aria-current={y === fromYear ? "page" : undefined}
            className={cn(
              "num flex min-h-11 items-center justify-center rounded text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
              y === fromYear ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {t("fromTo", { from: y, to: y + 1 })}
          </Link>
        ))}
      </nav>

      {withStudents.length === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noStudents", { year: fromYear })}</p>
      ) : (
        <NewYearForm key={fromYear} fromYear={fromYear} classes={withStudents} allClasses={classes} suggested={suggestMoves(classes)} />
      )}
    </div>
  );
}
