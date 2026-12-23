import "server-only";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

export type SubjectDTO = { id: string; name: string; grade: string | null; maxMark: number };

/** Subjects for every grade, or only those taught in `grade` (plus the all-grades ones). */
export async function listSubjects(grade?: string): Promise<SubjectDTO[]> {
  const supabase = await createClient();
  let query = supabase.from("sc_subjects").select("id, name, grade, max_mark").order("sort_order").order("name");
  if (grade !== undefined) query = query.or(`grade.is.null,grade.eq."${grade.replace(/["\\]/g, "")}"`);
  const { data, error } = await query;
  if (error) throw new Error("Could not load subjects");
  return data.map((s) => ({ id: s.id, name: s.name, grade: s.grade, maxMark: Number(s.max_mark) }));
}

export async function createSubject(input: { name: string; grade: string | null; maxMark: number }): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("sc_subjects")
    .insert({ name: input.name, grade: input.grade, max_mark: input.maxMark });
  return { ok: !error };
}

/** Subjects that already have marks: they keep their maximum and cannot be removed. */
export async function subjectsWithMarks(ids: string[]): Promise<Set<string>> {
  const supabase = await createClient();
  const found = await Promise.all(ids.map((id) => supabase.from("sc_grades").select("id", { count: "exact", head: true }).eq("subject_id", id)));
  if (found.some((f) => f.error)) throw new Error("Could not check the marks");
  return new Set(ids.filter((_, i) => (found[i].count ?? 0) > 0));
}

export type SubjectChange = "ok" | "has_marks" | "failed";

/** Renames a subject; a new maximum only while it has no marks (85 out of 100 must not become 85 out of 50). */
export async function updateSubject(id: string, input: { name: string; maxMark: number }): Promise<SubjectChange> {
  const before = await getSubject(id);
  if (!before) return "failed";
  if (before.maxMark !== input.maxMark && (await subjectsWithMarks([id])).has(id)) return "has_marks";
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_subjects").update({ name: input.name, max_mark: input.maxMark }).eq("id", id).select("id").maybeSingle();
  return error || !data ? "failed" : "ok";
}

/** Removes a subject nobody has marks in. */
export async function deleteSubject(id: string): Promise<SubjectChange> {
  if ((await subjectsWithMarks([id])).has(id)) return "has_marks";
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_subjects").delete().eq("id", id).select("id").maybeSingle();
  return error || !data ? "failed" : "ok";
}

export async function getSubject(id: string): Promise<SubjectDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_subjects").select("id, name, grade, max_mark").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return { id: data.id, name: data.name, grade: data.grade, maxMark: Number(data.max_mark) };
}

/** Marks already entered for one subject and term, by enrolment. */
export async function listMarks(subjectId: string, term: number, enrollmentIds: string[]): Promise<Record<string, number>> {
  if (enrollmentIds.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_grades")
    .select("enrollment_id, mark")
    .eq("subject_id", subjectId)
    .eq("term", term)
    .in("enrollment_id", enrollmentIds);
  if (error) throw new Error("Could not load marks");
  return Object.fromEntries(data.map((r) => [r.enrollment_id, Number(r.mark)]));
}

export type SaveCounts = { ok: true; locked: number } | { ok: false; reason: "not_your_subject" | "read_only" | "error" };

/**
 * One call for the class. New marks are saved; a saved mark is only changed when the
 * caller is the owner or a manager (the database counts the others as `locked`).
 */
export async function saveMarks(
  subjectId: string,
  term: number,
  marks: { enrollmentId: string; mark: number }[],
): Promise<SaveCounts> {
  if (marks.length === 0) return { ok: true, locked: 0 };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_save_marks", {
    p_subject: subjectId,
    p_term: term,
    p_marks: marks.map((m) => ({ enrollment_id: m.enrollmentId, mark: m.mark })),
  });
  if (error) return { ok: false, reason: error.message.includes("not_your_subject") ? "not_your_subject" : /^(locked|paused)$/.test(error.message.trim()) ? "read_only" : "error" };
  return { ok: true, locked: Number((data as { locked?: number } | null)?.locked ?? 0) };
}

export type TermRankDTO = { total: number; average: number; rank: number; classSize: number };

/** Every mark of a class for one term: enrolment → subject → mark. */
export async function listClassTermMarks(term: number, enrollmentIds: string[]): Promise<Record<string, Record<string, number>>> {
  if (enrollmentIds.length === 0) return {};
  const supabase = await createClient();
  // A big class with many subjects passes the 1000 rows one answer holds.
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("sc_grades")
        .select("enrollment_id, subject_id, mark")
        .eq("term", term)
        .in("enrollment_id", enrollmentIds)
        .order("id")
        .range(from, to),
    20_000,
  );
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.enrollment_id] ??= {})[r.subject_id] = Number(r.mark);
  return out;
}

/** Who has a mark in which subject this term, for the whole school. */
export async function listMarkedCells(term: number, enrollmentIds: string[]): Promise<{ enrollmentId: string; subjectId: string }[]> {
  const supabase = await createClient();
  const rows = await readByIds(enrollmentIds, (some, from, to) =>
    supabase.from("sc_grades").select("enrollment_id, subject_id").eq("term", term).in("enrollment_id", some).order("id").range(from, to),
  );
  return rows.map((r) => ({ enrollmentId: r.enrollment_id, subjectId: r.subject_id }));
}

/** Every mark of a class this school year, all terms. */
export async function listClassYearMarks(enrollmentIds: string[]): Promise<{ enrollmentId: string; subjectId: string; term: number; mark: number }[]> {
  if (enrollmentIds.length === 0) return [];
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("sc_grades").select("enrollment_id, subject_id, term, mark").in("enrollment_id", enrollmentIds).order("id").range(from, to),
    50_000,
  );
  return rows.map((r) => ({ enrollmentId: r.enrollment_id, subjectId: r.subject_id, term: r.term, mark: Number(r.mark) }));
}

/** Total, average and rank in class for one term (computed by the `sc_class_term_ranks` view). */
export async function listClassTermRanks(classId: string, year: number, term: number): Promise<Record<string, TermRankDTO>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_class_term_ranks")
    .select("enrollment_id, total, average, class_rank, class_size")
    .eq("class_id", classId)
    .eq("academic_year", year)
    .eq("term", term);
  if (error) throw new Error("Could not load ranks");
  return Object.fromEntries(
    data.map((r) => [
      r.enrollment_id,
      { total: Number(r.total), average: Number(r.average), rank: Number(r.class_rank), classSize: Number(r.class_size) },
    ]),
  );
}

export type ReportCardNoticeResult =
  | { ok: true; telegram: number; sms: number; noContact: number; already: number; noMarks: number }
  | { ok: false; reason: "forbidden" | "error" };

/**
 * Tell parents that a class's report cards for a term are ready (owner/manager only):
 * Telegram when the parent's chat is linked, otherwise SMS. The database tells each
 * student's parent at most once per term, so repeating only reaches late marks.
 */
export async function queueReportCardNotices(classId: string, year: number, term: number): Promise<ReportCardNoticeResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_queue_report_card_notices", {
    p_class_id: classId,
    p_year: year,
    p_term: term,
  });
  if (error) return { ok: false, reason: error.code === "42501" ? "forbidden" : "error" };
  const r = data as { telegram: number; sms: number; no_contact: number; already: number; no_marks: number };
  return { ok: true, telegram: r.telegram, sms: r.sms, noContact: r.no_contact, already: r.already, noMarks: r.no_marks };
}

export type StaffMemberDTO = { userId: string; fullName: string; role: "owner" | "manager" | "staff" };

/** Active people of this school (RLS on `profiles` keeps it to the caller's school). */
export async function listStaff(): Promise<StaffMemberDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("user_id, full_name, role")
    .eq("active", true)
    .order("full_name");
  if (error) throw new Error("Could not load staff");
  return data.map((p) => ({ userId: p.user_id, fullName: p.full_name, role: p.role }));
}

export type TeacherSubjectDTO = { id: string; userId: string; subjectId: string };

/** Which staff member teaches which subject, for the whole school. */
export async function listTeacherSubjects(): Promise<TeacherSubjectDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_teacher_subjects").select("id, user_id, subject_id");
  if (error) throw new Error("Could not load teachers");
  return data.map((r) => ({ id: r.id, userId: r.user_id, subjectId: r.subject_id }));
}

export type AssignResult = { ok: true } | { ok: false; reason: "duplicate" | "error" };

/** Owner/manager: let a staff member enter marks for a subject (RLS checks role and school). */
export async function assignTeacherSubject(userId: string, subjectId: string): Promise<AssignResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("sc_teacher_subjects").insert({ user_id: userId, subject_id: subjectId });
  if (!error) return { ok: true };
  return { ok: false, reason: error.code === "23505" ? "duplicate" : "error" };
}

/** Owner/manager: take a subject away from a teacher. */
export async function removeTeacherSubject(id: string): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("sc_teacher_subjects").delete({ count: "exact" }).eq("id", id);
  return { ok: !error && (count ?? 0) > 0 };
}

export type MarkChangeDTO = {
  id: number;
  enrollmentId: string;
  oldMark: number | null;
  newMark: number;
  changedBy: string | null;
  changedAt: string;
};

/** Latest saves and changes of one subject's marks for a term in one class (owner/manager only by RLS). */
export async function listMarkChanges(
  subjectId: string,
  term: number,
  enrollmentIds: string[],
  limit = 50,
): Promise<MarkChangeDTO[]> {
  if (enrollmentIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_mark_changes")
    .select("id, enrollment_id, old_mark, new_mark, changed_by, changed_at")
    .eq("subject_id", subjectId)
    .eq("term", term)
    .in("enrollment_id", enrollmentIds)
    .order("changed_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Could not load mark changes");
  return data.map((r) => ({
    id: r.id,
    enrollmentId: r.enrollment_id,
    oldMark: r.old_mark === null ? null : Number(r.old_mark),
    newMark: Number(r.new_mark),
    changedBy: r.changed_by,
    changedAt: r.changed_at,
  }));
}
