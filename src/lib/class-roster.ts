/** The roster of a class: every student with every subject, total, average and rank, for one term or the whole year. */
import type { XlsxCell } from "@/lib/xlsx";

export type RosterStudent = { enrollmentId: string; rollNo: number | null; fullName: string; studentNo: string | null };
export type RosterSubject = { id: string; name: string; maxMark: number };
export type RosterMark = { enrollmentId: string; subjectId: string; term: number; mark: number };
export type RosterRow = RosterStudent & {
  marks: (number | null)[];
  total: number | null;
  average: number | null;
  rank: number | null;
  /** Marks others in the class have and this student does not. */
  missing: number;
};
export type Roster = { rows: RosterRow[]; averages: (number | null)[]; ranked: number };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const mean = (list: readonly number[]) => (list.length ? list.reduce((s, n) => s + n, 0) / list.length : null);

/** The terms that have at least one mark, in order. */
export const termsWithMarks = (marks: readonly RosterMark[]) => [...new Set(marks.map((m) => m.term))].sort((a, b) => a - b);

/**
 * Over one term a cell is the mark; over several terms it is the subject's average of the terms the student has.
 * Total, average and rank follow the report card: the sum of the cells, their mean, and equal totals share a rank.
 */
export function classRoster(students: readonly RosterStudent[], subjects: readonly RosterSubject[], marks: readonly RosterMark[], terms: readonly number[]): Roster {
  const here = new Set(students.map((s) => s.enrollmentId));
  const byCell = new Map<string, number>();
  const taught = new Set<string>();
  for (const m of marks) {
    if (!here.has(m.enrollmentId) || !terms.includes(m.term)) continue;
    byCell.set(`${m.enrollmentId}|${m.subjectId}|${m.term}`, m.mark);
    taught.add(`${m.subjectId}|${m.term}`);
  }
  const rows = students.map((s): RosterRow => {
    let missing = 0;
    const exact = subjects.map((sub) => {
      const own: number[] = [];
      for (const term of terms) {
        const mark = byCell.get(`${s.enrollmentId}|${sub.id}|${term}`);
        if (mark !== undefined) own.push(mark);
        else if (taught.has(`${sub.id}|${term}`)) missing++;
      }
      return mean(own);
    });
    const cells = exact.map((v) => (v === null ? null : round2(v)));
    const have = cells.filter((v): v is number => v !== null);
    const total = have.length ? round2(have.reduce((a, b) => a + b, 0)) : null;
    return { ...s, marks: cells, total, average: total === null ? null : round2(total / have.length), rank: null, missing };
  });
  for (const r of rows) if (r.total !== null) r.rank = 1 + rows.filter((o) => o.total !== null && o.total > r.total!).length;
  return {
    rows,
    averages: subjects.map((_, i) => {
      const v = mean(rows.map((r) => r.marks[i]).filter((m): m is number => m !== null));
      return v === null ? null : round2(v);
    }),
    ranked: rows.filter((r) => r.rank !== null).length,
  };
}

export type YearCard = RosterStudent & {
  /** One row per subject: the mark of each term, then the average of the terms the student has. */
  subjects: { marks: (number | null)[]; average: number | null }[];
  terms: { total: number | null; average: number | null; rank: number | null }[];
  year: { total: number | null; average: number | null; rank: number | null };
  missing: number;
};

/** The year of every student side by side, term by term: the same figures as the roster and the report card of each term. */
export function yearCards(students: readonly RosterStudent[], subjects: readonly RosterSubject[], marks: readonly RosterMark[], terms: readonly number[]): { cards: YearCard[]; ranked: number } {
  const perTerm = terms.map((n) => classRoster(students, subjects, marks, [n]));
  const whole = classRoster(students, subjects, marks, terms);
  const sums = ({ total, average, rank }: RosterRow) => ({ total, average, rank });
  return {
    ranked: whole.ranked,
    cards: whole.rows.map((r, i) => ({
      enrollmentId: r.enrollmentId,
      rollNo: r.rollNo,
      fullName: r.fullName,
      studentNo: r.studentNo,
      subjects: subjects.map((_, k) => ({ marks: perTerm.map((t) => t.rows[i].marks[k]), average: r.marks[k] })),
      terms: perTerm.map((t) => sums(t.rows[i])),
      year: sums(r),
      missing: r.missing,
    })),
  };
}

export type RosterWords = { roll: string; name: string; studentNo: string; total: string; average: string; rank: string; missing: string; classAverage: string };

/** The same roster as rows for an Excel sheet; an empty cell where there is no mark. */
export function rosterSheet(title: string, subjects: readonly RosterSubject[], roster: Roster, w: RosterWords): XlsxCell[][] {
  return [
    [w.roll, w.name, w.studentNo, ...subjects.map((s) => `${s.name} (${s.maxMark})`), w.total, w.average, w.rank, w.missing],
    ...roster.rows.map((r) => [r.rollNo, r.fullName, r.studentNo, ...r.marks, r.total, r.average, r.rank, r.missing || null]),
    [null, w.classAverage, null, ...roster.averages],
    [],
    [title],
  ];
}
