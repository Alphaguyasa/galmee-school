/**
 * The demo school shown to school owners on sales visits. Only a business with exactly this name (and the school
 * vertical, checked again in the database) can be reset, and only by its owner.
 */
export const DEMO_TENANT_NAME = "Galmee School Demo";

export function canResetDemo(tenantName: string, role: string): boolean {
  return tenantName === DEMO_TENANT_NAME && role === "owner";
}

export type DemoResetResult = "ok" | "not_ready" | "not_allowed" | "failed";

/** Database error -> what the screen says. 42883 / PGRST202: the reset function is not in the database yet. */
export function demoResetOutcome(error: { code?: string; message?: string } | null): DemoResetResult {
  if (!error) return "ok";
  if (error.code === "42883" || error.code === "PGRST202") return "not_ready";
  if (error.code === "42501" || /owner_only|not_demo_tenant|not_signed_in/.test(error.message ?? "")) return "not_allowed";
  return "failed";
}
