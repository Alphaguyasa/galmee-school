"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { resetDemoSchool } from "@/server/dal/demo";

export type DemoResetState = { error?: "not_ready" | "not_allowed" | "failed" } | undefined;

/** Owner of the demo school: remove every school row in it and load the sample school again. */
export async function resetDemo(_prev: DemoResetState, formData: FormData): Promise<DemoResetState> {
  if (formData.get("confirm") !== "reset") return { error: "failed" };
  const result = await resetDemoSchool();
  if (result !== "ok") return { error: result };
  revalidatePath("/", "layout");
  redirect("/?demo=reset");
}
