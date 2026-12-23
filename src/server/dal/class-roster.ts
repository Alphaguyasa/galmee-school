import "server-only";
import { listClassYearMarks, listSubjects, type SubjectDTO } from "./marks";
import { listRegister } from "./students";
import type { RosterMark, RosterStudent } from "@/lib/class-roster";
import { currentSchoolYear } from "@/lib/school-year";

export type RosterData = { students: RosterStudent[]; subjects: SubjectDTO[]; marks: RosterMark[] };

/** The students of a class in roll order, the subjects of its grade and every mark of this school year. */
export async function getRosterData(klass: { id: string; grade: string }): Promise<RosterData> {
  const [subjects, register] = await Promise.all([listSubjects(klass.grade), listRegister({ year: currentSchoolYear(), classId: klass.id })]);
  const marks = await listClassYearMarks(register.map((r) => r.enrollmentId));
  return { students: register.map(({ enrollmentId, rollNo, fullName, studentNo }) => ({ enrollmentId, rollNo, fullName, studentNo })), subjects, marks };
}
