"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Printer, TriangleAlert } from "lucide-react";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { Button } from "@/components/ui/button";
import type { CoverLesson } from "@/lib/timetable";

type Lesson = CoverLesson & { id: string; className: string; subject: string; hours: string | null; away: string };

/** The proposal, to change by hand, then shared with the teachers or printed for the wall. Nothing of it is kept. */
export function CoverPlanForm({ school, day, lessons }: { school: string; day: string; lessons: Lesson[] }) {
  const t = useTranslations("timetable");
  const locale = useLocale();
  const [who, setWho] = useState<Record<string, string>>(() => Object.fromEntries(lessons.map((l) => [l.id, l.choice ?? ""])));
  const nameOf = (l: Lesson) => l.free.find((x) => x.key === who[l.id])?.name ?? null;
  const twice = (l: Lesson) => Boolean(who[l.id]) && lessons.some((o) => o.id !== l.id && o.period === l.period && who[o.id] === who[l.id]);
  const line = (l: Lesson) => `${t("lesson", { n: l.period })}${l.hours ? ` (${l.hours})` : ""} · ${l.className} · ${l.subject}: ${nameOf(l) ?? t("coverNobody")}`;
  const text = [`${school} · ${t("coverTitle")} · ${day}`, ...lessons.map(line)].join("\n");
  return (
    <section aria-labelledby="cover" className="grid gap-3">
      <header className="grid gap-0.5">
        <p className="hidden font-bold print:block">{school}</p>
        <h2 id="cover" className="text-lg font-bold">
          {t("coverHeading", { day })}
        </h2>
      </header>
      <ol className="divide-y rounded-lg border bg-card">
        {lessons.map((l) => (
          <li key={l.id} className="grid break-inside-avoid gap-2 p-3 sm:grid-cols-2 sm:items-center">
            <div className="grid min-w-0 gap-0.5">
              <p className="font-bold break-words">
                {l.className} · {l.subject}
              </p>
              <p className="num text-sm text-muted-foreground">
                {t("lesson", { n: l.period })}
                {l.hours ? ` · ${l.hours}` : ""} · {t("coverFor", { name: l.away })}
              </p>
            </div>
            <div className="grid gap-1">
              {l.free.length > 0 ? (
                <select
                  aria-label={t("coverChoose", { n: l.period, name: l.className })}
                  value={who[l.id]}
                  onChange={(e) => setWho((prev) => ({ ...prev, [l.id]: e.target.value }))}
                  className="h-12 min-w-0 rounded-md border border-input bg-card px-3 text-base print:hidden"
                >
                  <option value="">{t("coverNobody")}</option>
                  {l.free.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="font-semibold text-destructive print:hidden">{t("coverNoneFree")}</p>
              )}
              <p className="hidden font-bold print:block">{nameOf(l) ?? "________________"}</p>
              {twice(l) ? (
                <p role="status" className="flex items-start gap-1.5 text-sm font-semibold text-destructive print:hidden">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {t("coverTwice")}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 print:hidden">
        <ShareTextButton lang={locale} label={t("coverShare")} text={text} />
        <Button type="button" variant="outline" size="lg" onClick={() => window.print()}>
          <Printer aria-hidden />
          {t("print")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground print:hidden">{t("coverKept")}</p>
    </section>
  );
}
