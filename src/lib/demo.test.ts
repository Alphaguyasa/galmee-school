import { describe, expect, it } from "vitest";
import { canResetDemo, demoResetOutcome } from "./demo";

describe("canResetDemo", () => {
  it("only the owner of the business named exactly Galmee School Demo", () => {
    expect(canResetDemo("Galmee School Demo", "owner")).toBe(true);
    expect(canResetDemo("Galmee School Demo", "manager")).toBe(false);
    expect(canResetDemo("Galmee School Demo", "staff")).toBe(false);
    expect(canResetDemo("Galmee School Demo", "teacher")).toBe(false);
    expect(canResetDemo("galmee school demo", "owner")).toBe(false);
    expect(canResetDemo("Galmee School Demo ", "owner")).toBe(false);
    expect(canResetDemo("Bright Future School", "owner")).toBe(false);
  });
});

describe("demoResetOutcome", () => {
  it("maps database answers", () => {
    expect(demoResetOutcome(null)).toBe("ok");
    expect(demoResetOutcome({ code: "PGRST202", message: "Could not find the function" })).toBe("not_ready");
    expect(demoResetOutcome({ code: "42883", message: "function does not exist" })).toBe("not_ready");
    expect(demoResetOutcome({ code: "42501", message: "owner_only" })).toBe("not_allowed");
    expect(demoResetOutcome({ code: "P0001", message: "not_demo_tenant" })).toBe("not_allowed");
    expect(demoResetOutcome({ code: "23503", message: "violates foreign key" })).toBe("failed");
  });
});
