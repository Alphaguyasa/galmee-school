/** The school years a leaving letter lists: one line per year, newest first, with the average of the terms that have marks. */
export type LetterEnrollment = { enrollmentId: string; year: number; classLabel: string };
export type LetterTerm = { enrollmentId: string; term: number; average: number };
export type LetterYear = { year: number; classLabel: string; average: number | null; terms: number };

export function letterYears(enrollments: readonly LetterEnrollment[], terms: readonly LetterTerm[]): LetterYear[] {
  return [...enrollments]
    .sort((a, b) => b.year - a.year)
    .map((e) => {
      const own = terms.filter((t) => t.enrollmentId === e.enrollmentId);
      return {
        year: e.year,
        classLabel: e.classLabel,
        average: own.length ? Math.round((own.reduce((s, t) => s + t.average, 0) / own.length) * 10) / 10 : null,
        terms: own.length,
      };
    });
}
