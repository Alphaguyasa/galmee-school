import { describe, expect, it } from "vitest";
import { shownDay } from "./shown-day";

const at = (iso: string) => new Date(iso);

describe("the day a kept screen is about", () => {
  it("yesterday's copy of today is about the real today", () => {
    expect(shownDay("2026-12-22", "2026-12-22", at("2026-12-23T05:00:00Z"))).toEqual({ day: "2026-12-23", moved: true });
  });
  it("changes at midnight in Addis Ababa, not in Greenwich", () => {
    expect(shownDay("2026-12-22", "2026-12-22", at("2026-12-22T20:59:00Z")).moved).toBe(false);
    expect(shownDay("2026-12-22", "2026-12-22", at("2026-12-22T21:01:00Z"))).toEqual({ day: "2026-12-23", moved: true });
  });
  it("a day somebody chose stays, and a clock that runs behind changes nothing", () => {
    expect(shownDay("2026-12-20", "2026-12-22", at("2026-12-23T05:00:00Z"))).toEqual({ day: "2026-12-20", moved: false });
    expect(shownDay("2026-12-22", "2026-12-22", at("2020-01-01T05:00:00Z"))).toEqual({ day: "2026-12-22", moved: false });
  });
});
