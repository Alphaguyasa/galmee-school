import { describe, expect, it } from "vitest";
import { isBotLink, parentInvite } from "./parent-telegram";

const URL = "https://t.me/galmee_bot?start=ABCDEFGHJKLMNPQRSTUVWXYZ23";

describe("isBotLink", () => {
  it("takes a link of the bot and nothing else", () => {
    expect(isBotLink(URL)).toBe(true);
    for (const bad of [null, "", "http://t.me/galmee_bot?start=ABCDEFGHJK", "https://t.me.evil.example/galmee_bot?start=ABCDEFGHJK", "https://t.me/galmee_bot", `${URL} x`]) expect(isBotLink(bad)).toBe(false);
  });
});

describe("parentInvite", () => {
  it("names the school and carries the link in every language", () => {
    for (const lang of ["am", "om", "en"] as const) {
      const text = parentInvite(lang, "Abdi Bori School", URL);
      expect(text.startsWith("Abdi Bori School")).toBe(true);
      expect(text).toContain(`${URL} `);
    }
  });
});
