"use server";

import { parentTelegramIsOn } from "@/lib/parent-telegram";
import { createParentLink, type ParentLinkResult } from "@/server/dal/parent-telegram";
import { uuidParam } from "@/server/validation";

export async function makeParentLink(guardianId: unknown): Promise<ParentLinkResult> {
  const id = uuidParam.safeParse(guardianId);
  if (!id.success || !parentTelegramIsOn()) return { ok: false, code: "failed" };
  return createParentLink(id.data);
}
