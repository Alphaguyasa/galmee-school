/** What a teacher enters without network (attendance, marks): it waits on the phone like a fee payment and is sent later. */
import { plainNumber } from "@/lib/galmee/typed-number";
import type { QueueEntry } from "@/lib/galmee/offline-queue";
import type { RpcResult } from "@/lib/galmee/offline-sync";

/** Reasons shown when the database left some entries alone: saved already, and the sender may not change them. */
export const ATTENDANCE_LOCKED = "attendance_locked";
export const MARKS_LOCKED = "marks_locked";

/** Enrollment id to attendance status, or to a mark as typed. */
export type ClassEntries = Record<string, string>;

export const attendanceArgs = (day: string, entries: ClassEntries) => ({
  p_day: day,
  p_marks: Object.entries(entries).map(([enrollment_id, status]) => ({ enrollment_id, status })),
});

export const marksArgs = (subjectId: string, term: number, entries: ClassEntries) => ({
  p_subject: subjectId,
  p_term: term,
  p_marks: Object.entries(entries).map(([enrollment_id, mark]) => ({ enrollment_id, mark: Number(mark) })),
});

/**
 * The database saves what it can and counts the entries it left alone (`locked`). When they were sent from the
 * phone's queue that must not vanish as "sent", so it becomes a refusal the teacher sees.
 */
export function lockedResult(res: RpcResult, reason: string): RpcResult {
  if (res.error) return res;
  const locked = Number((res.data as { locked?: number } | null)?.locked ?? 0);
  return locked > 0 ? { data: null, error: { message: reason }, status: 409 } : res;
}

type Waiting = readonly Pick<QueueEntry, "rpc" | "args" | "state">[];

function collect(entries: Waiting, rpc: string, matches: (args: Record<string, unknown>) => boolean, value: "status" | "mark", enrollmentIds: readonly string[]): ClassEntries {
  const here = new Set(enrollmentIds);
  const out: ClassEntries = {};
  for (const e of entries) {
    if (e.rpc !== rpc || e.state !== "pending" || !matches(e.args) || !Array.isArray(e.args.p_marks)) continue;
    for (const m of e.args.p_marks as { enrollment_id: string; status?: string; mark?: number }[]) if (here.has(m.enrollment_id)) out[m.enrollment_id] = String(m[value]);
  }
  return out;
}

/** The attendance for this day still waiting on the phone, the newest entry winning, for the students on the screen. */
export const waitingAttendance = (entries: Waiting, day: string, enrollmentIds: readonly string[]) =>
  collect(entries, "sc_save_attendance", (a) => a.p_day === day, "status", enrollmentIds);

export const waitingMarks = (entries: Waiting, subjectId: string, term: number, enrollmentIds: readonly string[]) =>
  collect(entries, "sc_save_marks", (a) => a.p_subject === subjectId && a.p_term === term, "mark", enrollmentIds);

/** Only what differs from what is saved or already sent: an old copy of the page must not overwrite newer entries. */
export function changedEntries(now: ClassEntries, known: ClassEntries): ClassEntries {
  return Object.fromEntries(Object.entries(now).filter(([id, v]) => known[id] !== v));
}

/** The typed marks, empty boxes left out; null when one is not a number from 0 to the maximum with at most 2 decimals. */
export function readMarks(typed: ClassEntries, maxMark: number): ClassEntries | null {
  const out: ClassEntries = {};
  for (const [id, raw] of Object.entries(typed)) {
    const text = plainNumber(raw).trim();
    if (text === "") continue;
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(text) || Number(text) > maxMark) return null;
    out[id] = String(Number(text));
  }
  return out;
}
