export type Role = "owner" | "manager" | "staff";
export type Assignment = { userId: string; subjectId: string };

/**
 * Subjects a person may enter marks for. `null` means no limit: the person is the owner
 * or a manager, or the school has not given any teacher a subject yet.
 * The database applies the same rule when marks are saved (`not_your_subject`).
 */
export function allowedSubjectIds(role: Role, userId: string, assignments: Assignment[]): Set<string> | null {
  if (role !== "staff" || assignments.length === 0) return null;
  return new Set(assignments.filter((a) => a.userId === userId).map((a) => a.subjectId));
}

/** Teachers of each subject, by name, for the subjects screen. */
export function teachersBySubject<T extends Assignment & { id: string }>(
  assignments: T[],
  names: Map<string, string>,
): Map<string, { id: string; userId: string; fullName: string }[]> {
  const out = new Map<string, { id: string; userId: string; fullName: string }[]>();
  for (const a of assignments) {
    const fullName = names.get(a.userId);
    if (fullName === undefined) continue; // left the school or deactivated
    const list = out.get(a.subjectId) ?? [];
    list.push({ id: a.id, userId: a.userId, fullName });
    out.set(a.subjectId, list);
  }
  for (const list of out.values()) list.sort((x, y) => x.fullName.localeCompare(y.fullName));
  return out;
}
