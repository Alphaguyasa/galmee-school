import { describe, expect, it } from "vitest";
import { nextSchoolDay, noticeDay, noticeMessage, noticeProblem, noticeText, noticeTime, NOTICE_KINDS, NOTICE_LANGS, type Notice } from "./school-notice";

// 23 December 2026 is a Wednesday, Tahsas 14, 2019.
const base: Notice = { kind: "meeting", from: "2026-12-23", to: "2026-12-23", time: "09:00", own: "" };

describe("a note to all parents", () => {
  it("names the weekday with the Ethiopian date", () => {
    expect(noticeDay("2026-12-23", "en")).toMatch(/^Wednesday, Tahsas 14, 2019$/);
    expect(noticeDay("2026-12-27", "am")).toMatch(/^እሑድ /);
    expect(noticeDay("2026-12-28", "om")).toMatch(/^Wiixata, /);
  });
  it("says the time as parents say it, and both ways in English", () => {
    expect(noticeTime("09:00", "am")).toBe("ከጠዋቱ 3:00 ሰዓት");
    expect(noticeTime("14:30", "om")).toBe("sa'aatii 8:30 (waaree booda)");
    expect(noticeTime("18:05", "am")).toBe("ከምሽቱ 12:05 ሰዓት");
    expect(noticeTime("12:00", "en")).toBe("12:00 PM (6:00 Ethiopian time)");
    expect(noticeTime("06:00", "en")).toBe("6:00 AM (12:00 Ethiopian time)");
  });
  it("tells when lessons go on: never on a weekend", () => {
    expect(nextSchoolDay("2026-12-23")).toBe("2026-12-24");
    expect(nextSchoolDay("2026-12-25")).toBe("2026-12-28");
    expect(noticeText({ ...base, kind: "closed", from: "2026-12-24", to: "2026-12-25" }, "en")).toContain("Lessons go on again on Monday, Tahsas 19, 2019.");
  });
  it("a day too few or an end before the start is said, not printed", () => {
    expect(noticeProblem(base)).toBeNull();
    expect(noticeProblem({ ...base, time: "" })).toBe("time");
    expect(noticeProblem({ ...base, kind: "exam", to: "2026-12-20" })).toBe("order");
    expect(noticeProblem({ ...base, kind: "own", own: " x " })).toBe("text");
    expect(noticeText({ ...base, time: "25:00" }, "am")).toBe("");
  });
  it("every kind has a sentence in every language, and nothing is left open", () => {
    for (const kind of NOTICE_KINDS.filter((k) => k !== "own"))
      for (const lang of NOTICE_LANGS)
        for (const to of ["2026-12-23", "2026-12-30"]) {
          const text = noticeText({ ...base, kind, to }, lang);
          expect(text.length, `${kind} ${lang}`).toBeGreaterThan(20);
          expect(text).not.toMatch(/undefined|NaN|\$\{/);
        }
  });
  it("puts the school first and the office's own line last", () => {
    const text = noticeMessage("Hope School", { ...base, own: " Bring the report card. " }, ["om", "en"]);
    expect(text.split("\n\n")).toEqual(["Hope School", expect.stringMatching(/^Walgahiin/), expect.stringMatching(/^Parents'/), "Bring the report card."]);
  });
});
