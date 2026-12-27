"use client";

import { createOfflineQueue, type OfflineQueue } from "@/lib/galmee/offline-queue";
import { createLateReplay } from "@/lib/galmee/late-replay";
import { createSyncEngine, type RpcCall, type SyncEngine } from "@/lib/galmee/offline-sync";
import { ATTENDANCE_LOCKED, lockedResult, MARKS_LOCKED } from "@/lib/class-offline";
import { createClient } from "@/lib/supabase/client";

/**
 * What may wait on this phone for the network. A fee payment is idempotent on `p_client_ref`; attendance and marks are
 * by nature (the same entries change nothing the second time), so their functions take no reference.
 */
export const QUEUEABLE_RPCS = ["sc_record_fee_payment", "sc_save_attendance", "sc_save_marks"] as const;

/** Reasons a waiting entry was refused that have their own message. */
export const REFUSAL_CODES = ["overpayment", "invoice_not_found", "invalid_amount", "forbidden", "not_your_subject", ATTENDANCE_LOCKED, MARKS_LOCKED] as const;

/** Says whether the school is read-only (unpaid after the grace days, or closed). Set by the signed-in frame. */
let writeLocked: () => boolean = () => false;
export function setWriteLock(check: (() => boolean) | null): void {
  writeLocked = check ?? (() => false);
}

let instance: { queue: OfflineQueue; engine: SyncEngine } | null = null;

/** One queue and one replay engine per browser tab. */
export function getOffline(): { queue: OfflineQueue; engine: SyncEngine } {
  if (instance) return instance;
  const supabase = createClient();
  const call: RpcCall = async (rpc, args) => {
    if (rpc === "sc_save_attendance") {
      const { p_day, p_marks } = args as { p_day: string; p_marks: never };
      const { data, error, status } = await supabase.rpc("sc_save_attendance", { p_day, p_marks });
      return lockedResult({ data, error, status }, ATTENDANCE_LOCKED);
    }
    if (rpc === "sc_save_marks") {
      const { p_subject, p_term, p_marks } = args as { p_subject: string; p_term: number; p_marks: never };
      const { data, error, status } = await supabase.rpc("sc_save_marks", { p_subject, p_term, p_marks });
      return lockedResult({ data, error, status }, MARKS_LOCKED);
    }
    // The list above is the only way in; the queue refuses any other name.
    const { data, error, status } = await supabase.rpc(rpc as (typeof QUEUEABLE_RPCS)[number], args as never);
    return { data, error, status };
  };
  // Money of an earlier day goes with the time it was taken, so it counts on that day.
  const replay = createLateReplay({
    call,
    late: async (args) => {
      const { data, error, status } = await supabase.rpc("replay_entry" as never, args as never);
      return { data, error, status };
    },
  });
  const queue = createOfflineQueue({ dbName: "galmee-school-queue", rpcs: QUEUEABLE_RPCS });
  instance = { queue, engine: createSyncEngine({ queue, call, replay, isClosed: () => writeLocked() }) };
  return instance;
}
