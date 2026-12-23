import { notFound, redirect } from "next/navigation";
import { ClassResultsView } from "@/components/class-results-view";
import { classResults } from "@/lib/class-results";
import { currentSchoolYear } from "@/lib/school-year";
import { listClassTermMarks, listSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";
import { marksQuerySchema } from "@/server/validation";

/** One class, one term: each subject's average, highest, lowest and students under half marks (owner/manager). */
export default async function ClassResultsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = marksQuerySchema.parse(await searchParams);
  const [{ profile }, classes] = await Promise.all([getSession(), listClasses()]);
  // Teachers may only see their own subjects' marks; the whole-class view is for the office.
  if (profile.role === "staff") redirect("/marks");
  const selected = classes.find((c) => c.id === query.class);
  if (!selected) notFound();
  const term = query.term ?? 1;
  const [subjects, register] = await Promise.all([listSubjects(selected.grade), listRegister({ year: currentSchoolYear(), classId: selected.id })]);
  const ids = register.map((r) => r.enrollmentId);
  const marks = await listClassTermMarks(term, ids);
  const sections = classes.filter((c) => c.grade === selected.grade).length;
  return <ClassResultsView compare={sections > 1} classId={selected.id} classLabel={`${selected.grade} ${selected.section}`} term={term} r={classResults(subjects, marks, ids)} />;
}
