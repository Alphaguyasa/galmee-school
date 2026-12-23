/** How far the marks of a term are: for every class, the subjects that are not finished. */
export type ProgressClass = { id: string; grade: string; section: string };
export type ProgressSubject = { id: string; name: string; grade: string | null };
export type OpenSubject = { id: string; name: string; entered: number };
export type ClassProgress = ProgressClass & {
  students: number;
  subjects: number;
  /** Subjects with a mark for every student. */
  done: number;
  /** Marks entered out of students × subjects, 0-100, rounded down so 100 means all of them. */
  percent: number;
  open: OpenSubject[];
};

/** Classes without students or subjects are left out; those with the most to do come first. */
export function marksProgress(
  classes: readonly ProgressClass[],
  subjects: readonly ProgressSubject[],
  enrolled: readonly { enrollmentId: string; classId: string }[],
  marked: readonly { enrollmentId: string; subjectId: string }[],
): ClassProgress[] {
  const classOf = new Map(enrolled.map((e) => [e.enrollmentId, e.classId]));
  const size = new Map<string, number>();
  for (const id of classOf.values()) size.set(id, (size.get(id) ?? 0) + 1);
  const count = new Map<string, Set<string>>();
  for (const m of marked) {
    const classId = classOf.get(m.enrollmentId);
    if (!classId) continue;
    const key = `${classId}|${m.subjectId}`;
    count.set(key, (count.get(key) ?? new Set()).add(m.enrollmentId));
  }
  return classes
    .flatMap((c): ClassProgress[] => {
      const students = size.get(c.id) ?? 0;
      const own = subjects.filter((s) => s.grade === null || s.grade === c.grade);
      if (students === 0 || own.length === 0) return [];
      const entered = own.map((s) => ({ id: s.id, name: s.name, entered: count.get(`${c.id}|${s.id}`)?.size ?? 0 }));
      const open = entered.filter((s) => s.entered < students);
      const sum = entered.reduce((n, s) => n + s.entered, 0);
      return [{ id: c.id, grade: c.grade, section: c.section, students, subjects: own.length, done: own.length - open.length, percent: Math.floor((sum / (students * own.length)) * 100), open }];
    })
    .sort((a, b) => a.percent - b.percent);
}
