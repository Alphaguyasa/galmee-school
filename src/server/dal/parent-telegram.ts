import "server-only";
import { isBotLink } from "@/lib/parent-telegram";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

export type ParentTelegramDTO = { name: string; phone: string | null; connected: boolean };

/** Whether this parent gets the school's messages on Telegram; the number of the chat itself stays on the server. */
export async function getParentTelegram(guardianId: string): Promise<ParentTelegramDTO | null> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_guardians").select("full_name, phone, telegram_chat_id").eq("id", guardianId).maybeSingle();
  if (error) throw new Error("Could not load the parent");
  return data ? { name: data.full_name, phone: data.phone, connected: Boolean(data.telegram_chat_id) } : null;
}

export type ParentLinkResult = { ok: true; url: string } | { ok: false; code: "tooMany" | "notReady" | "failed" };

/** A link for one parent: once, for three days. A new one replaces the old one. */
export async function createParentLink(guardianId: string): Promise<ParentLinkResult> {
  await getSession();
  const { data, error } = await (await createClient()).rpc("bot_create_guardian_code", { p_guardian: guardianId });
  if (error) return { ok: false, code: error.message.includes("too_many_codes") ? "tooMany" : error.message.includes("bot_not_configured") ? "notReady" : "failed" };
  return isBotLink(data) ? { ok: true, url: data } : { ok: false, code: "failed" };
}
