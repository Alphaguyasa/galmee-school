"use client";

import { useTranslations } from "next-intl";
import { saveAttendanceAction } from "@/actions/attendance";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { useClassEntries } from "@/components/use-class-entries";
import { attendanceArgs, waitingAttendance } from "@/lib/class-offline";
import { useBilling } from "@/lib/galmee/use-billing";

// Text on a filled tone: white in the light theme, dark ink in the dark one (--destructive-foreground).
const STATUSES = [
  { value: "present", active: "peer-checked:border-paid peer-checked:bg-paid peer-checked:text-destructive-foreground" },
  { value: "absent", active: "peer-checked:border-margin peer-checked:bg-margin peer-checked:text-destructive-foreground" },
  { value: "late", active: "peer-checked:border-warning peer-checked:bg-warning peer-checked:text-destructive-foreground" },
  { value: "excused", active: "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground" },
] as const;

export type AttendanceRow = { enrollmentId: string; rollNo: number | null; fullName: string; status: string; /** Already in the database for this day. */ saved: boolean };

/** One class on one day; works without network (see useClassEntries). */
export function AttendanceForm({ day, rows }: { day: string; rows: AttendanceRow[] }) {
  const t = useTranslations("attendance");
  const { locked } = useBilling();
  const { entries, set, state, pending, save } = useClassEntries({
    start: Object.fromEntries(rows.map((r) => [r.enrollmentId, r.status])),
    // Everyone starts as present on a day not saved yet: those are sent too.
    saved: Object.fromEntries(rows.filter((r) => r.saved).map((r) => [r.enrollmentId, r.status])),
    waiting: (list) => waitingAttendance(list, day, rows.map((r) => r.enrollmentId)),
    rpc: "sc_save_attendance",
    args: (e) => attendanceArgs(day, e),
    send: (e) => {
      const form = new FormData();
      form.set("day", day);
      for (const [id, status] of Object.entries(e)) form.set(`mark_${id}`, status);
      return saveAttendanceAction(undefined, form);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="grid gap-4"
    >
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
                      checked={entries[r.enrollmentId] === s.value}
                      onChange={() => set(r.enrollmentId, s.value)}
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
