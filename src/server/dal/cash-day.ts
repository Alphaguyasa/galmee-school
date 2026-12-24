import "server-only";
import { cashDay, type CashDay } from "@/lib/galmee/cash-day";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/**
 * Fees taken in on one day (Addis Ababa), less receipts cancelled that day, which left the hands of the person who had
 * taken them in. Staff get only what they took in themselves (`mine`: their name).
 */
export async function getCashDay(day: string): Promise<{ cash: CashDay; names: Map<string, string>; mine: string | null }> {
  const { profile, userId } = await getSession();
  const mineOnly = profile.role !== "owner" && profile.role !== "manager";
  const [from, to] = [`${day}T00:00:00+03:00`, `${shiftDay(day, 1)}T00:00:00+03:00`];
  const supabase = await createClient();
  const [given, cancelled, people] = await Promise.all([
    readPages((a, b) => supabase.from("sc_fee_receipts").select("id, received_by, amount, method").gte("created_at", from).lt("created_at", to).order("id").range(a, b), 20_000),
    readPages((a, b) => supabase.from("sc_receipt_cancellations").select("id, receipt_id, amount, method").gte("created_at", from).lt("created_at", to).order("id").range(a, b), 20_000),
    supabase.from("profiles").select("user_id, full_name"),
  ]);
  // A total with payments missing would be a wrong number shown as a right one.
  if (given.capped || cancelled.capped) throw new Error("cash_day_too_many_payments");
  const receivers = await readByIds(cancelled.rows.map((c) => c.receipt_id), (some, a, b) => supabase.from("sc_fee_receipts").select("id, received_by").in("id", some).order("id").range(a, b));
  const receiver = new Map(receivers.map((r) => [r.id, r.received_by]));
  const own = <T extends { userId: string | null }>(rows: T[]) => (mineOnly ? rows.filter((r) => r.userId === userId) : rows);
  const taken = own(given.rows.map((r) => ({ userId: r.received_by, amount: Number(r.amount), method: r.method as string, current: true })));
  const back = own(cancelled.rows.map((c) => ({ userId: receiver.get(c.receipt_id) ?? null, amount: -Number(c.amount), method: c.method as string, current: true })));
  return {
    cash: { ...cashDay([...taken, ...back]), count: taken.length },
    // read-ok: only the names beside the figures; a line without one stays right.
    names: new Map((people.data ?? []).map((p) => [p.user_id, p.full_name])),
    mine: mineOnly ? profile.fullName : null,
  };
}
