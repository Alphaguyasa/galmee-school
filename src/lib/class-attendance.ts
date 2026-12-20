/**
 * Attendance by class over a period: how many of the marked student-days were present (late counts as
 * present, excused is left out of the rate), how many days the class was marked at all, and absences.
 * Only marked days count; a day nobody marked says nothing either way.
 */
export type ClassMark = { enrollmentId: string; day: string; status: string };

export type ClassAttendanceRow = {
  classLabel: string;
  students: number;
  daysMarked: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  /** Present + late over present + late + absent, 0-100 rounded; null when nothing counted. */
  rate: number | null;
};

export function classAttendance(marks: ClassMark[], classOf: Map<string, string>): ClassAttendanceRow[] {
  const by = new Map<string, { students: Set<string>; days: Set<string>; present: number; late: number; absent: number; excused: number }>();
  for (const m of marks) {
    const label = classOf.get(m.enrollmentId);
    if (!label) continue;
    const c = by.get(label) ?? { students: new Set(), days: new Set(), present: 0, late: 0, absent: 0, excused: 0 };
    c.students.add(m.enrollmentId);
    c.days.add(m.day);
    if (m.status === "present") c.present += 1;
    else if (m.status === "late") c.late += 1;
    else if (m.status === "absent") c.absent += 1;
    else if (m.status === "excused") c.excused += 1;
    by.set(label, c);
  }
  const rows = [...by].map(([classLabel, c]) => {
    const counted = c.present + c.late + c.absent;
    return {
      classLabel,
      students: c.students.size,
      daysMarked: c.days.size,
      present: c.present,
      late: c.late,
      absent: c.absent,
      excused: c.excused,
      rate: counted ? Math.round(((c.present + c.late) * 100) / counted) : null,
    };
  });
  // Lowest attendance first; classes with nothing counted go last; then by class name.
  return rows.sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.classLabel.localeCompare(b.classLabel, undefined, { numeric: true }));
}

/** Whole school over the same marks. */
export function schoolRate(rows: ClassAttendanceRow[]): number | null {
  const present = rows.reduce((s, r) => s + r.present + r.late, 0);
  const counted = present + rows.reduce((s, r) => s + r.absent, 0);
  return counted ? Math.round((present * 100) / counted) : null;
}
