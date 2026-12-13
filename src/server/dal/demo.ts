import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canResetDemo, demoResetOutcome, type DemoResetResult } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/**
 * Puts the demo school back to its sample state through sc_demo_reset (owner of "Galmee School Demo" only; the
 * database refuses every other business). Before that function exists the screen says so.
 */
export async function resetDemoSchool(): Promise<DemoResetResult> {
  const session = await getSession();
  if (!canResetDemo(session.tenant.name, session.profile.role)) return "not_allowed";
  // sc_demo_reset is newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { error } = await supabase.rpc("sc_demo_reset");
  return demoResetOutcome(error);
}
