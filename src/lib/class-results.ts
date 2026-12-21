/**
 * Class results for one term, per subject, from the marks already entered: how many are in, the class average as a
 * share of the subject's top mark, the highest and lowest mark, and how many students are under half marks.
 * Weakest subject first, so the director sees where a class needs help. Subjects with no marks yet come last.
 */
export type ResultSubject = { id: string; name: string; maxMark: number };

export type SubjectResult = {
  subjectId: string;
  name: string;
  maxMark: number;
  entered: number;
  /** 0..100, null when nothing is entered. */
  averagePct: number | null;
  highest: number | null;
  lowest: number | null;
  underHalf: number;
};

export type ClassResults = {
  subjects: SubjectResult[];
  students: number;
  /** Students with a mark in every subject. */
  complete: number;
  /** Mean of the subject averages (each out of 100), null when no subject has marks. */
  overallPct: number | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function classResults(
  subjects: ResultSubject[],
  marks: Record<string, Record<string, number>>,
  enrollmentIds: string[],
): ClassResults {
  const rows: SubjectResult[] = subjects.map((s) => {
    const got = enrollmentIds.map((e) => marks[e]?.[s.id]).filter((m): m is number => typeof m === "number" && Number.isFinite(m));
    const max = s.maxMark > 0 ? s.maxMark : 100;
    return {
      subjectId: s.id,
      name: s.name,
      maxMark: s.maxMark,
      entered: got.length,
      averagePct: got.length ? round1((got.reduce((a, b) => a + b, 0) / got.length / max) * 100) : null,
      highest: got.length ? Math.max(...got) : null,
      lowest: got.length ? Math.min(...got) : null,
      underHalf: got.filter((m) => m < max / 2).length,
    };
  });
  rows.sort((a, b) =>
    a.averagePct === null ? (b.averagePct === null ? a.name.localeCompare(b.name) : 1) : b.averagePct === null ? -1 : a.averagePct - b.averagePct || a.name.localeCompare(b.name),
  );
  const withMarks = rows.filter((r) => r.averagePct !== null);
  return {
    subjects: rows,
    students: enrollmentIds.length,
    complete: subjects.length === 0 ? 0 : enrollmentIds.filter((e) => subjects.every((s) => typeof marks[e]?.[s.id] === "number")).length,
    overallPct: withMarks.length ? round1(withMarks.reduce((a, r) => a + (r.averagePct as number), 0) / withMarks.length) : null,
  };
}
