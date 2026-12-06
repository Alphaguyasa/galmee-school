/**
 * Suggested moves for the new school year: every class goes to the same section of the
 * next grade (or the first section of it when that section does not exist), and the
 * highest grade finishes school. The owner can change any suggestion before saving.
 */
export type PromotionClass = { id: string; grade: string; section: string };
export type Move = { from: string; to: string | null };

const KG = /^(kg|k\.g|kindergarten|nursery|pre|lkg|ukg|ኬጂ|ቅድመ|መዋዕለ|mana\s*ijoollee|kgi)/i;

/**
 * Order of a grade name: kindergarten levels first, then by the first number in the name
 * ("Grade 2" before "Grade 10"), names without a number last in their given order.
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
