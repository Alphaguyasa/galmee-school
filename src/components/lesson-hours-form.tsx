"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { saveHoursAction } from "@/actions/timetable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBilling } from "@/lib/galmee/use-billing";
import { evenHours, localClock, MAX_PERIODS, type LessonTime } from "@/lib/timetable";

/** When each lesson starts and ends. One line fills in all of them; then any can be corrected. */
export function LessonHoursForm({ start }: { start: LessonTime[] }) {
  const t = useTranslations("timetable");
  const router = useRouter();
  const { locked } = useBilling();
  const [times, setTimes] = useState(start);
  const [plan, setPlan] = useState({ count: String(start.length || 7), first: start[0]?.starts ?? "08:00", minutes: "40", after: "3", pause: "20" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(Number(v)) || min));
  const set = (period: number, patch: Partial<LessonTime>) => setTimes((prev) => prev.map((x) => (x.period === period ? { ...x, ...patch } : x)));
  const field = (key: keyof typeof plan, label: string, type: "number" | "time", min?: number, max?: number) => (
    <div className="grid content-end gap-1">
      <Label htmlFor={key}>{label}</Label>
      <Input id={key} type={type} min={min} max={max} inputMode={type === "number" ? "numeric" : undefined} value={plan[key]} onChange={(e) => setPlan((p) => ({ ...p, [key]: e.target.value }))} className="num" />
    </div>
  );

  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-3 rounded-lg border bg-card p-4">
        <legend className="px-1 font-semibold">{t("fillAll")}</legend>
        <div className="grid grid-cols-2 gap-3">
          {field("count", t("howMany"), "number", 1, MAX_PERIODS)}
          {field("first", t("firstStarts"), "time")}
          {field("minutes", t("minutes"), "number", 10, 180)}
          {field("after", t("breakAfter"), "number", 0, MAX_PERIODS)}
          {field("pause", t("breakMinutes"), "number", 0, 120)}
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-12"
          disabled={!/^\d{2}:\d{2}$/.test(plan.first)}
          onClick={() => setTimes(evenHours(num(plan.count, 1, MAX_PERIODS), plan.first, num(plan.minutes, 10, 180), num(plan.after, 0, MAX_PERIODS), num(plan.pause, 0, 120)))}
        >
          {t("fill")}
        </Button>
      </fieldset>
      {times.length > 0 ? (
        <ol className="divide-y rounded-lg border bg-card">
          {times.map((x) => (
            <li key={x.period} className="grid grid-cols-[2rem_1fr_1fr] items-end gap-2 p-3">
              <span className="num pb-2 text-lg font-bold" aria-hidden>
                {x.period}
              </span>
              {(["starts", "ends"] as const).map((k) => (
                <div key={k} className="grid gap-1">
                  <Label htmlFor={`${k}${x.period}`} className="text-xs">
                    {t(k)} <span className="num text-muted-foreground">({localClock(x[k])})</span>
                    <span className="sr-only"> {t("lesson", { n: x.period })}</span>
                  </Label>
                  <Input id={`${k}${x.period}`} type="time" required value={x[k]} onChange={(e) => e.target.value && set(x.period, { [k]: e.target.value })} className="num" />
                </div>
              ))}
            </li>
          ))}
        </ol>
      ) : null}
      <p className="text-sm text-muted-foreground">{t("clockHint")}</p>
      {error || locked ? (
        <p role="alert" className="text-sm text-destructive">
          {t(locked ? "errorLocked" : error!)}
        </p>
      ) : null}
      <Button
        type="button"
        size="lg"
        disabled={pending || locked || times.length === 0}
        aria-busy={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const problem = await saveHoursAction(times).catch(() => "errorSave");
            if (problem) setError(problem);
            else router.push("/timetable");
          });
        }}
      >
        {t("saveHours")}
      </Button>
    </div>
  );
}
