import "server-only";
import { letterYears, type LetterYear } from "@/lib/leaving-letter";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

export type LeavingLetterDTO = {
  fullName: string;
  gender: string | null;
  studentNo: string | null;
  guardianName: string | null;
  years: LetterYear[];
  /** Days marked in the latest year, and on how many of them the student was there (late counts as there). */
  marked: number;
  present: number;
  owed: number;
};

/** Everything a leaving letter says about one student. RLS keeps it to this school. */
export async function getLeavingLetter(studentId: string): Promise<LeavingLetterDTO | null> {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("sc_student_register")
    .select("enrollment_id, academic_year, grade, section, full_name, gender, student_no, guardian_name")
    .eq("student_id", studentId)
    .order("academic_year", { ascending: false })
    .limit(20);
  if (error) throw new Error("Could not load the student");
  if (rows.length === 0) return null;
  const latest = rows[0];
  const [ranks, attendance, bills] = await Promise.all([
    supabase.from("sc_class_term_ranks").select("enrollment_id, term, average").in("enrollment_id", rows.map((r) => r.enrollment_id)),
    supabase.from("sc_attendance").select("day, status").eq("enrollment_id", latest.enrollment_id).order("day").limit(400),
    readPages(
      (from, to) => supabase.from("sc_invoice_register").select("invoice_id, remaining").eq("student_id", studentId).gt("remaining", 0).order("invoice_id").range(from, to),
      2000,
    ),
  ]);
  if (ranks.error || attendance.error) throw new Error("Could not load the student");
  return {
    fullName: latest.full_name,
    gender: latest.gender,
    studentNo: latest.student_no,
    guardianName: latest.guardian_name,
    years: letterYears(
      rows.map((r) => ({ enrollmentId: r.enrollment_id, year: r.academic_year, classLabel: `${r.grade} ${r.section}` })),
      ranks.data.map((r) => ({ enrollmentId: r.enrollment_id, term: r.term, average: Number(r.average) })),
    ),
    marked: attendance.data.length,
    present: attendance.data.filter((a) => a.status === "present" || a.status === "late").length,
    owed: Math.round(bills.rows.reduce((s, b) => s + Number(b.remaining) * 100, 0)) / 100,
  };
}
