import { describe, expect, it } from "vitest";
import { backwardMoves, defaultFromYear, gradeRank, orderedGrades, promotionPlan, sortClasses, suggestMoves } from "./promotion";

const c = (id: string, grade: string, section = "A") => ({ id, grade, section });

describe("gradeRank / orderedGrades", () => {
  it("puts kindergarten first and sorts grades by number, not text", () => {
    const classes = [c("1", "Grade 10"), c("2", "Grade 2"), c("3", "KG 2"), c("4", "KG 1"), c("5", "Grade 1")];
    expect(orderedGrades(classes)).toEqual(["KG 1", "KG 2", "Grade 1", "Grade 2", "Grade 10"]);
  });
  it("understands Amharic and Oromo names with numbers", () => {
    expect(gradeRank("ኬጂ 3")).toBeLessThan(gradeRank("1ኛ ክፍል"));
    expect(gradeRank("Kutaa 4")).toBe(4);
  });
  it("keeps names without a number last, in their given order", () => {
    expect(orderedGrades([c("1", "Special"), c("2", "Grade 3"), c("3", "Remedial")])).toEqual(["Grade 3", "Special", "Remedial"]);
  });
});

describe("suggestMoves", () => {
  const classes = [c("g1a", "Grade 1", "A"), c("g1b", "Grade 1", "B"), c("g2a", "Grade 2", "A"), c("g2b", "Grade 2", "b"), c("g3", "Grade 3", "A"), c("kg", "KG 3", "C")];
  const moves = Object.fromEntries(suggestMoves(classes).map((m) => [m.from, m.to]));
  it("moves each section to the same section of the next grade", () => {
    expect(moves.g1a).toBe("g2a");
    expect(moves.g1b).toBe("g2b"); // section match ignores case
  });
  it("falls back to the first section when the next grade has no such section", () => {
    expect(moves.kg).toBe("g1a");
    expect(moves.g2b).toBe("g3");
  });
  it("lets the highest grade finish school", () => {
    expect(moves.g3).toBeNull();
  });
});

describe("backwardMoves", () => {
  it("flags moves to the same or a lower grade, not finishing or moving up", () => {
    const classes = [c("a", "Grade 1"), c("b", "Grade 2"), c("d", "Grade 2", "B")];
    expect(
      backwardMoves(classes, [
        { from: "a", to: "b" },
        { from: "b", to: "a" },
        { from: "d", to: "b" },
        { from: "a", to: null },
      ]),
    ).toEqual(["b", "d"]);
  });
});

describe("defaultFromYear", () => {
  it("prepares next year before Meskerem and moves from last year in Meskerem and Tikimt", () => {
    expect(defaultFromYear(2018, 12)).toBe(2018);
    expect(defaultFromYear(2018, 13)).toBe(2018);
    expect(defaultFromYear(2019, 1)).toBe(2018);
    expect(defaultFromYear(2019, 2)).toBe(2018);
    expect(defaultFromYear(2019, 3)).toBe(2019);
  });
});

describe("promotionPlan", () => {
  const moves = [
    { from: "a", to: "b" },
    { from: "b", to: null },
    { from: "empty", to: "b" },
  ];
  it("keeps moves of classes with students and splits repeat and leave", () => {
    const plan = promotionPlan(["a", "b"], moves, { e1: "moves", e2: "repeats", e3: "leaves", e4: "repeats" }, ["a", "b"]);
    expect(plan).toEqual({ ok: true, moves: [moves[0], moves[1]], repeat: ["e2", "e4"], leave: ["e3"] });
  });
  it("refuses a move into a class that is not active", () => {
    expect(promotionPlan(["a"], [{ from: "a", to: "gone" }], {}, ["a", "b"])).toEqual({ ok: false, badClass: "a" });
  });
});

describe("sortClasses", () => {
  it("lists kindergarten first, Grade 2 before Grade 10, and sections in order", () => {
    const c = (grade: string, section = "A") => ({ grade, section });
    const list = [c("Grade 10"), c("Grade 2", "B"), c("Preparatory"), c("KG 2"), c("Grade 2"), c("KG 1")];
    expect(sortClasses(list).map((x) => `${x.grade} ${x.section}`)).toEqual(["KG 1 A", "KG 2 A", "Grade 2 A", "Grade 2 B", "Grade 10 A", "Preparatory A"]);
  });
});
