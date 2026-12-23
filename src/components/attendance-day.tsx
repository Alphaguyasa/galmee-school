"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, CloudOff } from "lucide-react";
import { AttendanceForm, type AttendanceRow } from "@/components/attendance-form";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { shiftDay } from "@/lib/school-year";
import { shownDay } from "@/lib/shown-day";

/** One class on one day: the day with its arrows, what is saved, and the form. `today` is the day the page was made. */
export function AttendanceDay({ classId, day: pageDay, today, rows, children }: { classId: string; day: string; today: string; rows: AttendanceRow[]; children: React.ReactNode }) {
  const t = useTranslations("attendance");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [at, setAt] = useState<{ day: string; moved: boolean }>({ day: pageDay, moved: false });

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "visible") return;
      const next = shownDay(pageDay, today);
      setAt((prev) => (prev.day === next.day && prev.moved === next.moved ? prev : next));
      if (next.moved && navigator.onLine) router.refresh();
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [pageDay, today, router]);

  const { day, moved } = at;
  // What this copy says was saved belongs to the day it was made.
  const shown = moved ? rows.map((r) => ({ ...r, status: "present", saved: false })) : rows;
  const saved = shown.filter((r) => r.saved);
  const count = (status: string) => saved.filter((r) => r.status === status).length;
  const href = (d: string) => `/attendance?class=${classId}${d === today && !moved ? "" : `&day=${d}`}`;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Link href={href(shiftDay(day, -1))} aria-label={t("previousDay")} className={buttonVariants({ variant: "outline", size: "icon" })}>
          <ChevronLeft aria-hidden />
        </Link>
        <p className="num text-center font-semibold">{formatEthiopianDate(day, locale)}</p>
        {day < today ? (
          <Link href={href(shiftDay(day, 1))} aria-label={t("nextDay")} className={buttonVariants({ variant: "outline", size: "icon" })}>
            <ChevronRight aria-hidden />
          </Link>
        ) : (
          <span className="size-12" aria-hidden />
        )}
      </div>
      {children}
      {moved ? (
        <p role="status" className="flex items-start gap-2 rounded-md border border-warn p-3 text-sm">
          <CloudOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          {t("keptCopy", { date: formatEthiopianDate(day, locale) })}
        </p>
      ) : (
        <p aria-live="polite" className="num text-sm font-semibold">
          {saved.length > 0 ? t("summary", { absent: count("absent"), late: count("late"), total: rows.length }) : t("notSavedYet")}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("emptyClass")}</p>
      ) : (
        <AttendanceForm key={`${classId}-${day}`} day={day} rows={shown} />
      )}
    </>
  );
}
