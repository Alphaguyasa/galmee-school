import { describe, expect, it } from "vitest";
import { guardianChange, samePhone } from "./guardian-change";

const almaz = { id: "g1", name: "Almaz Bekele", phone: "0911000001", relation: "mother" };
const typed = (over: Partial<{ name: string; phone: string; relation: string }> = {}) => ({ name: almaz.name, phone: "+251911000001", relation: "mother", ...over });

describe("samePhone", () => {
  it("knows one number in all its spellings", () => {
    expect(samePhone("0911000001", "+251 911 000 001")).toBe(true);
    expect(samePhone("0911000001", "0911000002")).toBe(false);
    expect(samePhone("", "")).toBe(false);
  });
});

describe("guardianChange", () => {
  it("does nothing when nothing changed, however the phone is written", () => {
    expect(guardianChange(almaz, typed(), "g1")).toEqual({ kind: "none" });
  });
  it("corrects a name without touching the phone or the Telegram connection", () => {
    expect(guardianChange(almaz, typed({ name: "Almaz Bekele Tola" }), "g1")).toEqual({
      kind: "update",
      guardianId: "g1",
      values: { name: "Almaz Bekele Tola", phone: "0911000001", relation: "mother" },
      dropTelegram: false,
    });
  });
  it("a new number updates the parent and drops the old Telegram chat", () => {
    expect(guardianChange(almaz, typed({ phone: "0922000009" }), null)).toMatchObject({ kind: "update", guardianId: "g1", values: { phone: "0922000009" }, dropTelegram: true });
  });
  it("another parent's number moves the student to that parent and rewrites nobody", () => {
    expect(guardianChange(almaz, typed({ phone: "0933000003", name: "Someone" }), "g2")).toEqual({ kind: "move", guardianId: "g2" });
  });
  it("a student with no parent gets one, or joins the parent who has the number", () => {
    expect(guardianChange(null, typed(), null)).toMatchObject({ kind: "create" });
    expect(guardianChange(null, typed(), "g1")).toEqual({ kind: "move", guardianId: "g1" });
  });
});
