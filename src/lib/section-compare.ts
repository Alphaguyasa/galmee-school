/** The sections of one grade side by side for one term: each subject's average per section, from `classResults`. */
import type { ClassResults } from "@/lib/class-results";

export type Section = { classId: string; label: string; results: ClassResults };
export type CompareRow = { subjectId: string; name: string; /** In the order of the sections; null when nothing is entered. */ averages: (number | null)[]; /** Points between the best and the weakest section; null with fewer than two. */ gap: number | null };

/** Points between two sections from which a subject is marked: less than that is ordinary difference between children. */
export const WIDE_GAP = 10;

const gapOf = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length < 2 ? null : Math.round((Math.max(...known) - Math.min(...known)) * 10) / 10;
};

/** Widest gap first, so the subject to talk about with the teachers is on top; subjects without two averages come last. */
export function compareSections(sections: readonly Section[]): { rows: CompareRow[]; overall: (number | null)[]; overallGap: number | null } {
  const names = new Map<string, string>();
  for (const s of sections) for (const r of s.results.subjects) names.set(r.subjectId, r.name);
  const rows = [...names].map(([subjectId, name]): CompareRow => {
    const averages = sections.map((s) => s.results.subjects.find((r) => r.subjectId === subjectId)?.averagePct ?? null);
    return { subjectId, name, averages, gap: gapOf(averages) };
  });
  rows.sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1) || a.name.localeCompare(b.name));
  const overall = sections.map((s) => s.results.overallPct);
  return { rows, overall, overallGap: gapOf(overall) };
}
