import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Award, ClipboardList, Columns3 } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PrintButton } from "@/components/print-button";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { buttonVariants } from "@/components/ui/button";
import type { ClassResults } from "@/lib/class-results";
import { cn } from "@/lib/utils";

/** Below these the average is shown as a warning / as urgent. */
const WARN_BELOW = 60;
const URGENT_BELOW = 50;

/** The class results screen body: term chips, class average, one row per subject (weakest first). */
export async function ClassResultsView({ classId, classLabel, term, r, compare = false }: { /** The grade has other sections to compare with. */ compare?: boolean; classId: string; classLabel: string; term: number; r: ClassResults }) {
  const [t, tm, tc] = await Promise.all([getTranslations("classResults"), getTranslations("marks"), getTranslations("certificates")]);
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const tone = (pct: number | null) =>
    pct == null ? "text-muted-foreground" : pct < URGENT_BELOW ? "text-urgent" : pct < WARN_BELOW ? "text-warn" : "text-money-in";

  return (
    <div className="grid max-w-2xl gap-4">
      <Link href={`/marks?class=${classId}&term=${term}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">
          {t("title")} · {classLabel} · {tm("termN", { n: term })}
        </h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <nav aria-label={tm("term")} className="flex flex-wrap gap-2 print:hidden">
        {[1, 2, 3, 4].map((n) => (
          <Link
            key={n}
            href={`/marks/results?class=${classId}&term=${n}`}
            aria-current={n === term ? "page" : undefined}
            className={cn(
              "flex h-11 items-center rounded-md border px-4 text-sm font-semibold",
              n === term ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {tm("termN", { n })}
          </Link>
        ))}
      </nav>
      {r.overallPct === null ? (
        <EmptyState icon={ClipboardList} message={t("empty")} />
      ) : (
        <>
          <div className="grid gap-0.5">
            <p className="text-lg">
              {t("overall")}: <span className={cn("num font-bold", tone(r.overallPct))}>{num.format(r.overallPct)}%</span>
            </p>
            <p className="text-sm text-muted-foreground">{t("complete", { complete: r.complete, students: r.students })}</p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintButton label={t("print")} />
            {compare ? (
              <Link href={`/marks/compare?class=${classId}&term=${term}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
                <Columns3 className="size-5 shrink-0" aria-hidden />
                {t("compare")}
              </Link>
            ) : null}
            <Link href={`/marks/certificates?class=${classId}&term=${term}`} prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
              <Award className="size-5 shrink-0" aria-hidden />
              {tc("title")}
            </Link>
          </div>
          <ListSheet>
            {r.subjects.map((s) => (
              <ListRow
                key={s.subjectId}
                title={s.name}
                sub={
                  s.averagePct === null ? (
                    t("notEntered")
                  ) : (
                    <span className="grid gap-0.5">
                      <span className="num">
                        {t("counts", { entered: s.entered, students: r.students, highest: num.format(s.highest ?? 0), lowest: num.format(s.lowest ?? 0), max: num.format(s.maxMark) })}
                      </span>
                      <span className={cn("text-xs", s.underHalf > 0 ? "font-semibold text-urgent" : "text-muted-foreground")}>
                        {t("underHalf", { count: s.underHalf })}
                      </span>
                    </span>
                  )
                }
                right={<span className={cn("num text-xl font-bold", tone(s.averagePct))}>{s.averagePct === null ? "—" : `${num.format(s.averagePct)}%`}</span>}
              />
            ))}
          </ListSheet>
        </>
      )}
    </div>
  );
}
