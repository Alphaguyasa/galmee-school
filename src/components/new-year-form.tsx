"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { promoteStudentsAction } from "@/actions/students";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { backwardMoves, type Move, type PromotionClass, type StudentChoice } from "@/lib/promotion";
import type { PromoteCounts } from "@/server/dal/students";

const FINISH = "__finish";
const CHOICES: StudentChoice[] = ["moves", "repeats", "leaves"];

export type NewYearClass = PromotionClass & { students: { enrollmentId: string; rollNo: number | null; fullName: string }[] };

/** Owner/manager: where each class goes, the few who repeat or leave, then one confirmed move. */
export function NewYearForm({
  fromYear,
  classes,
  allClasses,
  suggested,
}: {
  fromYear: number;
  /** Classes that have students in the year being moved from. */
  classes: NewYearClass[];
  /** Every active class (possible destinations). */
  allClasses: PromotionClass[];
  suggested: Move[];
}) {
  const t = useTranslations("newYear");
  const [moves, setMoves] = useState<Move[]>(suggested);
  const [choices, setChoices] = useState<Record<string, StudentChoice>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ counts?: PromoteCounts; error?: string } | null>(null);

  const label = (c: PromotionClass) => `${c.grade} ${c.section}`;
  const backward = useMemo(() => new Set(backwardMoves(allClasses, moves)), [allClasses, moves]);
  const destination = (id: string) => moves.find((m) => m.from === id)?.to ?? null;

  const totals = useMemo(() => {
    let moving = 0;
    let graduating = 0;
    let repeating = 0;
    let leaving = 0;
    for (const c of classes) {
      const finishes = destination(c.id) === null;
      for (const s of c.students) {
        const ch = choices[s.enrollmentId] ?? "moves";
        if (ch === "repeats") repeating++;
        else if (ch === "leaves") leaving++;
        else if (finishes) graduating++;
        else moving++;
      }
    }
    return { moving, graduating, repeating, leaving };
    // destination reads `moves`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes, choices, moves]);

  function setMove(from: string, value: string) {
    setMoves((all) => all.map((m) => (m.from === from ? { from, to: value === FINISH ? null : value } : m)));
    setResult(null);
  }

  function run() {
    setResult(null);
    startTransition(async () => {
      try {
        const r = await promoteStudentsAction({
          fromYear,
          moves: moves.filter((m) => classes.some((c) => c.id === m.from)),
          choices: Object.fromEntries(Object.entries(choices).filter(([, v]) => v !== "moves")),
          confirmed: true,
        });
        setResult(r.ok ? { counts: r.counts } : { error: r.error });
      } catch {
        setResult({ error: "errorSave" });
      }
    });
  }

  if (result?.counts) {
    const c = result.counts;
    return (
      <div role="status" className="grid gap-2 rounded-md border border-primary bg-card p-4">
        <p className="flex items-start gap-2 font-semibold">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          {t("done", { promoted: c.promoted, repeated: c.repeated, graduated: c.graduated, left: c.left })}
        </p>
        {c.already > 0 ? <p className="text-sm">{t("doneAlready", { count: c.already })}</p> : null}
        {c.notMoved > 0 ? <p className="text-sm text-destructive">{t("doneNotMoved", { count: c.notMoved })}</p> : null}
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <section aria-labelledby="ny-classes" className="grid gap-3">
        <h2 id="ny-classes" className="font-semibold">
          {t("classes")}
        </h2>
        <ul className="grid gap-3">
          {classes.map((c) => {
            const to = destination(c.id);
            return (
              <li key={c.id} className="grid gap-1.5 rounded-md border bg-card p-3">
                <Label htmlFor={`to-${c.id}`} className="flex flex-wrap justify-between gap-x-3">
                  <span>{t("goesTo", { name: label(c) })}</span>
                  <span className="font-normal text-muted-foreground">{t("students", { count: c.students.length })}</span>
                </Label>
                <Select id={`to-${c.id}`} value={to ?? FINISH} onChange={(e) => setMove(c.id, e.target.value)} disabled={pending}>
                  {allClasses.map((o) => (
                    <option key={o.id} value={o.id}>
                      {label(o)}
                    </option>
                  ))}
                  <option value={FINISH}>{t("finishes")}</option>
                </Select>
                {backward.has(c.id) ? (
                  <p className="flex items-center gap-1.5 text-sm text-destructive">
                    <TriangleAlert className="size-4 shrink-0" aria-hidden />
                    {t("backward")}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="ny-exceptions" className="grid gap-2">
        <h2 id="ny-exceptions" className="font-semibold">
          {t("exceptions")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("exceptionsHint")}</p>
        {classes.map((c) => {
          const marked = c.students.filter((s) => (choices[s.enrollmentId] ?? "moves") !== "moves").length;
          return (
            <details key={c.id} className="rounded-md border bg-card">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-3 font-semibold">
                <span>{label(c)}</span>
                {marked > 0 ? <span className="num text-sm text-primary">{marked}</span> : null}
              </summary>
              <ul className="grid gap-2 border-t p-3">
                {c.students.map((s) => (
                  <li key={s.enrollmentId}>
                    <fieldset className="grid gap-1.5">
                      <legend className="text-sm">
                        <span className="num mr-2 text-muted-foreground">{s.rollNo ?? ""}</span>
                        {s.fullName}
                      </legend>
                      <div className="grid grid-cols-3 gap-1.5">
                        {CHOICES.map((ch) => (
                          <label
                            key={ch}
                            className="flex min-h-11 items-center justify-center rounded-md border bg-background px-1 text-center text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                          >
                            <input
                              type="radio"
                              name={`s-${s.enrollmentId}`}
                              value={ch}
                              checked={(choices[s.enrollmentId] ?? "moves") === ch}
                              onChange={() => {
                                setChoices((all) => ({ ...all, [s.enrollmentId]: ch }));
                                setResult(null);
                              }}
                              disabled={pending}
                              className="sr-only"
                            />
                            {t(ch)}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </section>

      <div className="grid gap-3 rounded-md border bg-card p-3">
        <p className="num font-semibold">{t("summary", { moving: totals.moving, graduating: totals.graduating, repeating: totals.repeating, leaving: totals.leaving })}</p>
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-primary" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          {t("confirm")}
        </label>
        <Button type="button" size="lg" disabled={!confirmed || pending} aria-busy={pending} onClick={run} className="justify-self-start">
          {pending ? t("running") : t("run")}
        </Button>
        <div aria-live="polite">
          {result?.error ? (
            <p role="alert" className="text-sm text-destructive">
              {t(result.error)}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
