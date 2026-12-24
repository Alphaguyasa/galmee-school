/** Who gets a certificate of honour for a term, and whether the ranks are final. */
export type Honour = { enrollmentId: string; fullName: string; rank: number; average: number; classSize: number };
export const PLACES = [1, 3, 5, 10] as const;

/** Everybody up to that place, best first. Two on one place both get it, so there can be more than `places`. */
export function honours(register: readonly { enrollmentId: string; fullName: string }[], ranks: Readonly<Record<string, { rank: number; average: number; classSize: number }>>, places: number): Honour[] {
  return register
    .flatMap((r) => {
      const k = ranks[r.enrollmentId];
      return k && k.rank >= 1 && k.rank <= places ? [{ ...r, rank: k.rank, average: k.average, classSize: k.classSize }] : [];
    })
    .sort((a, b) => a.rank - b.rank || a.fullName.localeCompare(b.fullName));
}

/** Marks not entered yet; with any of them missing a rank can still change. */
export function missingMarks(subjectIds: readonly string[], enrollmentIds: readonly string[], marks: Readonly<Record<string, Readonly<Record<string, number>>>>): number {
  return enrollmentIds.reduce((n, e) => n + subjectIds.filter((s) => marks[e]?.[s] === undefined).length, 0);
}
