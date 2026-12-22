/** Attendance taken without network: it waits on the phone like a fee payment and is sent when the network is back. */
import type { QueueEntry } from "@/lib/galmee/offline-queue";
import type { RpcResult } from "@/lib/galmee/offline-sync";

/** Reason shown when someone else already saved other marks for a day that has passed. */
export const ATTENDANCE_LOCKED = "attendance_locked";

export type AttendanceMarks = Record<string, string>;

export const attendanceArgs = (day: string, marks: AttendanceMarks) => ({
  p_day: day,
  p_marks: Object.entries(marks).map(([enrollment_id, status]) => ({ enrollment_id, status })),
});

/**
 * The database saves what it can and counts the marks it left alone (`locked`: an earlier day, already saved
 * differently, sent by someone who may not change it). That must not vanish from the phone as "sent".
 */
export function attendanceResult(res: RpcResult): RpcResult {
  if (res.error) return res;
  const locked = Number((res.data as { locked?: number } | null)?.locked ?? 0);
  return locked > 0 ? { data: null, error: { message: ATTENDANCE_LOCKED }, status: 409 } : res;
}

/** The marks for this day still waiting on the phone, the newest entry winning, for the students on the screen. */
export function waitingMarks(entries: readonly Pick<QueueEntry, "rpc" | "args" | "state">[], day: string, enrollmentIds: readonly string[]): AttendanceMarks {
  const here = new Set(enrollmentIds);
  const out: AttendanceMarks = {};
  for (const e of entries) {
    if (e.rpc !== "sc_save_attendance" || e.state !== "pending" || e.args.p_day !== day || !Array.isArray(e.args.p_marks)) continue;
    for (const m of e.args.p_marks as { enrollment_id: string; status: string }[]) if (here.has(m.enrollment_id)) out[m.enrollment_id] = m.status;
  }
  return out;
}
