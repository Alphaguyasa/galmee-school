/**
 * Suggested moves for the new school year: every class goes to the same section of the
 * next grade (or the first section of it when that section does not exist), and the
 * highest grade finishes school. The owner can change any suggestion before saving.
 */
export type PromotionClass = { id: string; grade: string; section: string };
export type Move = { from: string; to: string | null };

const KG = /^(kg|k\.g|kindergarten|nursery|pre(?!paratory)|lkg|ukg|ኬጂ|ቅድመ|መዋዕለ|mana\s*ijoollee|kgi)/i;

/**
 * Order of a grade name: kindergarten levels first, then by the first number in the name
 * ("Grade 2" before "Grade 10"), names without a number last in their given order.
 * "Preparatory" is the last school years, not kindergarten.
 */
export function gradeRank(grade: string): number {
  const text = grade.trim();
  const n = /\d+/.exec(text);
  const num = n ? Number(n[0]) : NaN;
  if (KG.test(text)) return -100 + (Number.isNaN(num) ? 0 : num);
  return Number.isNaN(num) ? Number.POSITIVE_INFINITY : num;
}

/** Distinct grades from lowest to highest. Grades of equal rank keep the order they came in. */
export function orderedGrades(classes: PromotionClass[]): string[] {
  const seen: string[] = [];
  for (const c of classes) if (!seen.includes(c.grade)) seen.push(c.grade);
  return seen
    .map((g, i) => ({ g, i, r: gradeRank(g) }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r - b.r))
    .map((x) => x.g);
}

/** Classes the way a school lists them: by grade (KG, 1, 2 … 10), then by section. */
export function sortClasses<T extends { grade: string; section: string }>(classes: readonly T[]): T[] {
  const rank = new Map(classes.map((c) => [c.grade, gradeRank(c.grade)]));
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  return [...classes].sort((a, b) => {
    const [x, y] = [rank.get(a.grade)!, rank.get(b.grade)!];
    return (x === y ? 0 : x - y) || byName(a.grade, b.grade) || byName(a.section, b.section);
  });
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function suggestMoves(classes: PromotionClass[]): Move[] {
  const grades = orderedGrades(classes);
  return classes.map((c) => {
    const next = grades[grades.indexOf(c.grade) + 1];
    if (next === undefined) return { from: c.id, to: null };
    const options = classes.filter((o) => o.grade === next);
    const match = options.find((o) => sameText(o.section, c.section)) ?? options[0];
    return { from: c.id, to: match.id };
  });
}

/** Moves that would send a class to a lower grade or keep it in the same one: worth a second look. */
export function backwardMoves(classes: PromotionClass[], moves: Move[]): string[] {
  const byId = new Map(classes.map((c) => [c.id, c]));
  const order = orderedGrades(classes);
  return moves
    .filter((m) => {
      if (m.to === null) return false;
      const from = byId.get(m.from);
      const to = byId.get(m.to);
      return from !== undefined && to !== undefined && order.indexOf(to.grade) <= order.indexOf(from.grade);
    })
    .map((m) => m.from);
}

/**
 * Which year to move from. Before Meskerem 1 the school is still in its year and prepares the next one;
 * in Meskerem and Tikimt (months 1-2) the new year has started, so the move is from last year into this one.
 */
export function defaultFromYear(ethYear: number, ethMonth: number): number {
  return ethMonth <= 2 ? ethYear - 1 : ethYear;
}

export type StudentChoice = "moves" | "repeats" | "leaves";

/**
 * What goes to the database: the class moves the owner settled on, and the students who repeat or leave.
 * Moves only for classes that have students in the year; a class sent to a class that no longer exists is refused.
 */
export function promotionPlan(
  classesWithStudents: string[],
  moves: Move[],
  choices: Record<string, StudentChoice>,
  activeClassIds: string[],
): { ok: true; moves: Move[]; repeat: string[]; leave: string[] } | { ok: false; badClass: string } {
  const active = new Set(activeClassIds);
  const wanted = new Set(classesWithStudents);
  const out: Move[] = [];
  for (const m of moves) {
    if (!wanted.has(m.from)) continue;
    if (m.to !== null && !active.has(m.to)) return { ok: false, badClass: m.from };
    out.push(m);
  }
  const repeat: string[] = [];
  const leave: string[] = [];
  for (const [enrollment, choice] of Object.entries(choices)) {
    if (choice === "repeats") repeat.push(enrollment);
    else if (choice === "leaves") leave.push(enrollment);
  }
  return { ok: true, moves: out, repeat, leave };
}
