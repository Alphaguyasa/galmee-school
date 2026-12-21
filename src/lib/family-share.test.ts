import { describe, expect, it } from "vitest";
import { familyShareText } from "./family-share";

// Made-up school, parent and children.
const children = [
  { fullName: "Child One", classLabel: "5 A", bills: [{ remaining: 1500 }, { remaining: 250.5 }] },
  { fullName: "Child Two", classLabel: "2 B", bills: [] },
  { fullName: "Child Three", classLabel: "1 A", bills: [{ remaining: 800 }] },
];

describe("familyShareText", () => {
  it("lists each child who owes, then the total", () => {
    expect(familyShareText({ lang: "en", school: "Sample School", guardian: "Parent", children })).toBe(
      ["Sample School → Parent", "Fees still to pay:", "• Child One (5 A): 1,750.50 birr", "• Child Three (1 A): 800.00 birr", "Total: 2,550.50 birr", "", "Thank you."].join("\n"),
    );
  });
  it("Amharic, Afaan Oromo, nothing owed, no parent name", () => {
    expect(familyShareText({ lang: "am", school: "S", guardian: "P", children })).toContain("ጠቅላላ: 2,550.50 ብር");
    expect(familyShareText({ lang: "om", school: "S", guardian: null, children: [children[1]] })).toBe("S\nKaffaltiin hin kaffalamne hin jiru.\nGalatoomaa.");
  });
});
