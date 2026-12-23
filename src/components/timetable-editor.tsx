"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Copy, TriangleAlert } from "lucide-react";
import { saveWeekAction } from "@/actions/timetable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useBilling } from "@/lib/galmee/use-billing";
import { busyIn, cellKey, MAX_PERIODS, type Slot } from "@/lib/timetable";
import { cn } from "@/lib/utils";

type Cell = { subjectId: string; teacher: string };
const EMPTY: Cell = { subjectId: "", teacher: "" };

/** The week of one class, one day at a time. Nothing is saved until "Save the week". */
export function TimetableEditor({
  classId,
  start,
  others,
  subjects,
  teachers,
  subjectTeacher,
  classNames,
  periods: firstPeriods,
}: {
  classId: string;
  start: Slot[];
  /** The other classes, to say when a teacher is busy. */
  others: Slot[];
  subjects: { id: string; name: string }[];
  /** Names to choose from while typing. */
  teachers: string[];
  /** Who usually teaches a subject: filled in when the subject is chosen. */
  subjectTeacher: Record<string, string>;
  classNames: Record<string, string>;
  periods: number;
}) {
  const t = useTranslations("timetable");
  const router = useRouter();
  const { locked } = useBilling();
  const [cells, setCells] = useState<Record<string, Cell>>(() => Object.fromEntries(start.map((s) => [cellKey(s.weekday, s.period), { subjectId: s.subjectId, teacher: s.teacherName ?? "" }])));
  const [day, setDay] = useState(0);
  const [periods, setPeriods] = useState(firstPeriods);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  const at = (weekday: number, period: number) => cells[cellKey(weekday, period)] ?? EMPTY;
  const set = (period: number, patch: Partial<Cell>) => {
    setCopied(null);
    setCells((prev) => ({ ...prev, [cellKey(day, period)]: { ...(prev[cellKey(day, period)] ?? EMPTY), ...patch } }));
  };
  // The same subject has the same teacher in this class: what was typed last wins over the general assignment.
  const usual = (subjectId: string) => Object.values(cells).findLast((c) => c.subjectId === subjectId && c.teacher.trim())?.teacher ?? subjectTeacher[subjectId] ?? "";
  const rows = Array.from({ length: periods }, (_, i) => i + 1);
  const filled = (weekday: number) => rows.filter((p) => at(weekday, p).subjectId).length;

  function copyTo(weekday: number) {
    setCells((prev) => ({ ...prev, ...Object.fromEntries(rows.map((p) => [cellKey(weekday, p), { ...(prev[cellKey(day, p)] ?? EMPTY) }])) }));
    setCopied(weekday);
  }

  function save() {
    setError(null);
    const slots = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => rows.flatMap((period) => (at(weekday, period).subjectId ? [{ weekday, period, subjectId: at(weekday, period).subjectId, teacher: at(weekday, period).teacher }] : [])));
    startTransition(async () => {
      const problem = await saveWeekAction({ classId, slots }).catch(() => "errorSave");
      if (problem) setError(problem);
      else router.push(`/timetable?class=${classId}`);
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div role="group" aria-label={t("day")} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === day}
            onClick={() => {
              setDay(d);
              setCopied(null);
            }}
            className={cn("grid min-h-12 content-center rounded-md border px-2 py-1 text-sm", d === day ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card")}
          >
            {t(`days.${d}`)}
            <span className="num text-xs font-normal">{filled(d) === 0 ? "—" : filled(d)}</span>
          </button>
        ))}
      </div>
      <datalist id="teachers">
        {teachers.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <ol className="divide-y rounded-lg border bg-card">
        {rows.map((p) => {
          const cell = at(day, p);
          const busy = cell.subjectId ? busyIn(others, day, p, cell.teacher) : [];
          return (
            <li key={`${day}.${p}`} className="grid grid-cols-[2rem_1fr] gap-2 p-3">
              <span className="num pt-2 text-lg font-bold" aria-hidden>
                {p}
              </span>
              <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                <div className="grid gap-1">
                  <Label htmlFor={`s${p}`} className="sr-only">
                    {t("lessonSubject", { n: p })}
                  </Label>
                  <Select id={`s${p}`} value={cell.subjectId} onChange={(e) => set(p, { subjectId: e.target.value, teacher: e.target.value ? usual(e.target.value) : "" })}>
                    <option value="">{t("free")}</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {cell.subjectId ? (
                  <div className="grid gap-1">
                    <Label htmlFor={`t${p}`} className="sr-only">
                      {t("lessonTeacher", { n: p })}
                    </Label>
                    <Input id={`t${p}`} list="teachers" value={cell.teacher} onChange={(e) => set(p, { teacher: e.target.value })} placeholder={t("teacher")} maxLength={80} autoComplete="off" aria-describedby={busy.length ? `b${p}` : undefined} />
                    {busy.length > 0 ? (
                      <p id={`b${p}`} className="flex items-start gap-1 text-sm font-semibold text-warn">
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {t("busy", { classes: busy.map((c) => classNames[c] ?? "?").join(", ") })}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {periods < MAX_PERIODS ? (
        <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => setPeriods((n) => n + 1)}>
          {t("addLesson")}
        </Button>
      ) : null}
      {filled(day) > 0 ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Copy className="size-4" aria-hidden />
            {t("copyTo", { day: t(`days.${day}`) })}
          </legend>
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5]
              .filter((d) => d !== day)
              .map((d) => (
                <Button key={d} type="button" variant="outline" className="min-h-11" onClick={() => copyTo(d)}>
                  {t(`days.${d}`)}
                </Button>
              ))}
          </div>
          <p aria-live="polite" className="text-sm empty:hidden">
            {copied !== null ? t("copied", { day: t(`days.${copied}`) }) : ""}
          </p>
        </fieldset>
      ) : null}
      {error || locked ? (
        <p role="alert" className="text-sm text-destructive">
          {t(locked ? "errorLocked" : error!)}
        </p>
      ) : null}
      <Button type="button" size="lg" disabled={pending || locked} aria-busy={pending} onClick={save}>
        {t("save")}
      </Button>
    </div>
  );
}
