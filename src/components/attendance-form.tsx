"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { saveAttendanceAction } from "@/actions/attendance";
import type { FormState } from "@/actions/auth";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { ATTENDANCE_LOCKED, attendanceArgs, waitingMarks, type AttendanceMarks } from "@/lib/attendance-offline";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";

// Text on a filled tone: white in the light theme, dark ink in the dark one (--destructive-foreground).
const STATUSES = [
  { value: "present", active: "peer-checked:border-paid peer-checked:bg-paid peer-checked:text-destructive-foreground" },
  { value: "absent", active: "peer-checked:border-margin peer-checked:bg-margin peer-checked:text-destructive-foreground" },
  { value: "late", active: "peer-checked:border-warning peer-checked:bg-warning peer-checked:text-destructive-foreground" },
  { value: "excused", active: "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground" },
] as const;

export type AttendanceRow = { enrollmentId: string; rollNo: number | null; fullName: string; status: string };

/**
 * One class on one day. Without network the marks wait on this phone and are sent later; coming back to the class
 * shows what waits, not the older marks of the saved page.
 */
export function AttendanceForm({ day, rows }: { day: string; rows: AttendanceRow[] }) {
  const t = useTranslations("attendance");
  const router = useRouter();
  const { locked } = useBilling();
  const [marks, setMarks] = useState<AttendanceMarks>(() => Object.fromEntries(rows.map((r) => [r.enrollmentId, r.status])));
  const [state, setState] = useState<FormState>(undefined);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let gone = false;
    const ids = rows.map((r) => r.enrollmentId);
    getOffline()
      .queue.list("pending")
      .then((entries) => {
        const waiting = waitingMarks(entries, day, ids);
        if (gone || Object.keys(waiting).length === 0) return;
        setMarks((m) => ({ ...m, ...waiting }));
        setState({ info: "waitingHere" });
      })
      .catch(() => {}); // no storage on this browser: nothing can be waiting
    return () => {
      gone = true;
    };
    // Once per class and day (the page gives the form a new key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Keeps the marks on the phone, or sends them when the network is there after all. */
  async function queueMarks(): Promise<FormState> {
    try {
      const r = await getOffline().engine.callOrQueue("sc_save_attendance", attendanceArgs(day, marks));
      if (r.status === "queued") return { info: "savedOnPhone" };
      if (r.status === "ok") return { info: "saved" };
      return r.error.message === ATTENDANCE_LOCKED ? { info: "savedSomeLocked" } : { error: "errorSave" };
    } catch (e) {
      return { error: e instanceof QueueClosedError ? "errorLocked" : "errorSave" };
    }
  }

  async function save(): Promise<FormState> {
    const older = await getOffline()
      .queue.counts()
      .then((c) => c.pending > 0)
      .catch(() => false);
    // Older entries go first, or marks taken earlier would overwrite these.
    if (!navigator.onLine || older) return queueMarks();
    const form = new FormData();
    form.set("day", day);
    for (const [id, status] of Object.entries(marks)) form.set(`mark_${id}`, status);
    try {
      return await saveAttendanceAction(undefined, form);
    } catch (e) {
      if (e instanceof TypeError || !navigator.onLine) return queueMarks();
      throw e;
    }
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await save();
      startTransition(() => {
        setState(result);
        if (navigator.onLine) router.refresh();
      });
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <ul className="border-t">
        {rows.map((r) => (
          <li key={r.enrollmentId} className="grid grid-cols-[2.75rem_1fr] border-b">
            <span className="num flex items-center justify-center border-r-2 border-margin text-sm text-muted-foreground">
              {r.rollNo ?? ""}
            </span>
            <fieldset className="grid min-w-0 gap-2 py-2 pl-3">
              <legend className="float-left truncate font-semibold">{r.fullName}</legend>
              <div className="clear-both grid grid-cols-4 gap-1">
                {STATUSES.map((s) => (
                  <label key={s.value} className="min-w-0 cursor-pointer">
                    <input
                      type="radio"
                      name={`mark_${r.enrollmentId}`}
                      value={s.value}
                      checked={marks[r.enrollmentId] === s.value}
                      onChange={() => setMarks((m) => ({ ...m, [r.enrollmentId]: s.value }))}
                      className="peer sr-only"
                    />
                    <span
                      className={`flex h-12 items-center justify-center truncate rounded-md border px-1 text-xs peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50 ${s.active}`}
                    >
                      {t(s.value)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      <FormFeedback state={locked ? { error: "errorLocked" } : state} t={t} />
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4">
        <Button type="submit" size="lg" className="w-full md:w-auto" disabled={pending || locked} aria-busy={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
