import "server-only";
import { phoneForms, phoneSearch } from "@/lib/phone";
import { sameName } from "@/lib/same-name";
import { sortClasses } from "@/lib/promotion";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { listCancelledOfInvoices } from "./cancellations";
import { cleanSearchTerm } from "@/server/validation";

export type ClassDTO = { id: string; grade: string; section: string };
export type RegisterRowDTO = {
  enrollmentId: string;
  studentId: string;
  photoPath: string | null;
  rollNo: number | null;
  fullName: string;
  studentNo: string | null;
  classLabel: string;
  guardianName: string | null;
  guardianPhone: string | null;
};
export type WriteResult = { ok: true } | { ok: false; reason: "duplicate" | "exists" | "error" };

const REGISTER_LIMIT = 200;

export async function listClasses(): Promise<ClassDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_classes")
    .select("id, grade, section")
    .eq("active", true);
  if (error) throw new Error("Could not load classes");
  return sortClasses(data);
}

/** One class, a hidden one too: its bills can still be open. */
export async function getClass(id: string): Promise<ClassDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sc_classes").select("id, grade, section").eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load the class");
  return data;
}

/** One class in roll order, or a search across the whole school when `q` is given. */
export async function listRegister(input: {
  year: number;
  classId?: string;
  q?: string;
}): Promise<RegisterRowDTO[]> {
  const supabase = await createClient();
  let query = supabase
    .from("sc_student_register")
    .select("enrollment_id, student_id, roll_no, full_name, student_no, grade, section, guardian_name, guardian_phone, photo_path")
    .eq("academic_year", input.year)
    .eq("status", "active");

  const term = input.q ? cleanSearchTerm(input.q) : "";
  if (term) {
    const compact = term.replace(/[\s-]/g, "");
    query = /^\+?\d+$/.test(compact)
      ? query.or(`guardian_phone.ilike."*${phoneSearch(term) ?? compact}*",student_no.ilike."*${compact}*"`)
      : query.or(`full_name.ilike."*${term}*",student_no.ilike."*${term}*",guardian_name.ilike."*${term}*"`);
    query = query.order("full_name");
  } else if (input.classId) {
    query = query.eq("class_id", input.classId).order("roll_no");
  } else {
    return [];
  }

  const { data, error } = await query.limit(REGISTER_LIMIT);
  if (error) throw new Error("Could not load the register");
  return data.map((r) => ({
    enrollmentId: r.enrollment_id,
    studentId: r.student_id,
    photoPath: r.photo_path,
    rollNo: r.roll_no,
    fullName: r.full_name,
    studentNo: r.student_no,
    classLabel: `${r.grade} ${r.section}`,
    guardianName: r.guardian_name,
    guardianPhone: r.guardian_phone,
  }));
}

export type ParentContactDTO = { guardianId: string; name: string; phone: string; children: string[]; classIds: string[] };

/** Every parent with a child enrolled this year, children grouped under the parent. */
export async function listParentContacts(year: number): Promise<ParentContactDTO[]> {
  const supabase = await createClient();
  const { rows: data } = await readPages(
    (from, to) =>
      supabase
        .from("sc_student_register")
        .select("guardian_id, guardian_name, guardian_phone, full_name, grade, section, class_id")
        .eq("academic_year", year)
        .eq("status", "active")
        .not("guardian_id", "is", null)
        .order("guardian_name")
        .order("enrollment_id")
        .range(from, to),
    20_000,
  );

  const byGuardian = new Map<string, ParentContactDTO>();
  for (const r of data) {
    if (!r.guardian_id || !r.guardian_name || !r.guardian_phone) continue;
    const entry = byGuardian.get(r.guardian_id) ?? {
      guardianId: r.guardian_id,
      name: r.guardian_name,
      phone: r.guardian_phone,
      children: [],
      classIds: [],
    };
    entry.children.push(`${r.full_name} (${r.grade} ${r.section})`);
    if (r.class_id && !entry.classIds.includes(r.class_id)) entry.classIds.push(r.class_id);
    byGuardian.set(r.guardian_id, entry);
  }
  return [...byGuardian.values()];
}

export async function registerCounts(year: number): Promise<{ students: number; classes: number }> {
  const supabase = await createClient();
  const [students, classes] = await Promise.all([
    supabase
      .from("sc_student_register")
      .select("enrollment_id", { count: "exact", head: true })
      .eq("academic_year", year)
      .eq("status", "active"),
    supabase.from("sc_classes").select("id", { count: "exact", head: true }).eq("active", true),
  ]);
  if (students.error || classes.error) throw new Error("Could not load the counts");
  return { students: students.count ?? 0, classes: classes.count ?? 0 };
}

/** Marks already saved for one class on one day, by enrolment. */
export async function listAttendance(day: string, enrollmentIds: string[]): Promise<Record<string, string>> {
  if (enrollmentIds.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_attendance")
    .select("enrollment_id, status")
    .eq("day", day)
    .in("enrollment_id", enrollmentIds);
  if (error) throw new Error("Could not load attendance");
  return Object.fromEntries(data.map((r) => [r.enrollment_id, r.status]));
}

/** Every attendance mark of these students between two days (both included). */
export async function listAttendanceBetween(enrollmentIds: string[], fromDay: string, toDay: string): Promise<{ enrollmentId: string; day: string; status: string }[]> {
  const supabase = await createClient();
  const rows = await readByIds(enrollmentIds, (some, from, to) =>
    supabase.from("sc_attendance").select("enrollment_id, day, status").in("enrollment_id", some).gte("day", fromDay).lte("day", toDay).order("enrollment_id").order("day").range(from, to),
  );
  return rows.map((r) => ({ enrollmentId: r.enrollment_id, day: r.day, status: r.status }));
}

/** Every active student of a school year with the class. */
export async function listEnrolled(year: number): Promise<{ enrollmentId: string; classId: string }[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("sc_student_register").select("enrollment_id, class_id").eq("academic_year", year).eq("status", "active").order("enrollment_id").range(from, to),
    20_000,
  );
  return rows.map((r) => ({ enrollmentId: r.enrollment_id, classId: r.class_id }));
}

/** Days absent and late of each enrolment. An enrolment is one school year, so this is the whole year. */
export async function countAbsences(enrollmentIds: string[]): Promise<Record<string, { absent: number; late: number }>> {
  const supabase = await createClient();
  const rows = await readByIds(enrollmentIds, (some, from, to) =>
    supabase.from("sc_attendance").select("enrollment_id, status").in("enrollment_id", some).in("status", ["absent", "late"]).order("enrollment_id").order("day").range(from, to),
  );
  const out: Record<string, { absent: number; late: number }> = {};
  for (const r of rows) {
    const own = (out[r.enrollment_id] ??= { absent: 0, late: 0 });
    if (r.status === "absent") own.absent++;
    else own.late++;
  }
  return out;
}

/**
 * One call for the class. New entries are saved; a saved entry is changed on the same day
 * by anyone, on a past day only by the owner or a manager (the others come back as `locked`).
 */
export async function saveAttendance(
  day: string,
  marks: { enrollmentId: string; status: string }[],
): Promise<{ ok: boolean; readOnly?: boolean; locked: number; sms: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_save_attendance", {
    p_day: day,
    p_marks: marks.map((m) => ({ enrollment_id: m.enrollmentId, status: m.status })),
  });
  if (error) return { ok: false, readOnly: /^(locked|paused)$/.test(error.message.trim()), locked: 0, sms: 0 };
  const r = data as { locked?: number; sms?: number } | null;
  // `sms`: parents of students marked absent today who get an absence SMS (once per student per day).
  return { ok: true, locked: Number(r?.locked ?? 0), sms: Number(r?.sms ?? 0) };
}

function toResult(error: { code?: string } | null): WriteResult {
  if (!error) return { ok: true };
  return { ok: false, reason: error.code === "23505" ? "duplicate" : "error" };
}

/** Adds a class, or brings back a hidden one of the same name. */
export async function createClass(input: { grade: string; section: string }): Promise<WriteResult> {
  const supabase = await createClient();
  const { data: back, error: backError } = await supabase
    .from("sc_classes")
    .update({ active: true })
    .eq("grade", input.grade)
    .eq("section", input.section)
    .eq("active", false)
    .select("id");
  if (backError) return toResult(backError);
  if (back.length === 0) {
    const { error } = await supabase.from("sc_classes").insert({ grade: input.grade, section: input.section });
    if (error) return toResult(error);
  }
  await numberClasses();
  return { ok: true };
}

/** Stores the order of the classes, because the register, fee and report lists sort by it. */
async function numberClasses(): Promise<void> {
  const supabase = await createClient();
  // read-ok: the classes stay in their old order until the next change.
  const { data } = await supabase.from("sc_classes").select("id, grade, section, sort_order").eq("active", true);
  const moved = sortClasses(data ?? []).flatMap((c, i) => (c.sort_order === i ? [] : [{ id: c.id, sort_order: i }]));
  // A failed one only leaves that class in its old place; the next change to a class puts it right.
  await Promise.all(moved.map((m) => supabase.from("sc_classes").update({ sort_order: m.sort_order }).eq("id", m.id)));
}

export type ClassChange = { ok: true } | { ok: false; reason: "duplicate" | "error" | "fee" | "subject" | "students" | "gone" };

/**
 * Renames a class. Fees and subjects are kept by grade name, so the grade cannot change while one is set for it:
 * the class would silently lose that fee or subject.
 */
export async function renameClass(id: string, input: { grade: string; section: string }): Promise<ClassChange> {
  const supabase = await createClient();
  const { data: now, error } = await supabase.from("sc_classes").select("grade").eq("id", id).eq("active", true).maybeSingle();
  if (error) return { ok: false, reason: "error" };
  if (!now) return { ok: false, reason: "gone" };
  if (now.grade !== input.grade) {
    const [fees, subjects] = await Promise.all([
      supabase.from("sc_fee_plans").select("id").eq("grade", now.grade).eq("active", true).limit(1),
      supabase.from("sc_subjects").select("id").eq("grade", now.grade).limit(1),
    ]);
    if (fees.error || subjects.error) return { ok: false, reason: "error" };
    if (fees.data.length > 0) return { ok: false, reason: "fee" };
    if (subjects.data.length > 0) return { ok: false, reason: "subject" };
  }
  const { data: saved, error: saveError } = await supabase.from("sc_classes").update({ grade: input.grade, section: input.section }).eq("id", id).select("id");
  if (saveError) return { ok: false, reason: saveError.code === "23505" ? "duplicate" : "error" };
  if (saved.length === 0) return { ok: false, reason: "gone" };
  await numberClasses();
  return { ok: true };
}

/** Hides a class that has no active students this year. Its old attendance, marks and bills stay. */
export async function hideClass(id: string, year: number): Promise<ClassChange> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("sc_student_register")
    .select("enrollment_id", { count: "exact", head: true })
    .eq("class_id", id)
    .eq("status", "active")
    .gte("academic_year", year);
  if (error || count === null) return { ok: false, reason: "error" };
  if (count > 0) return { ok: false, reason: "students" };
  const { data, error: saveError } = await supabase.from("sc_classes").update({ active: false }).eq("id", id).select("id");
  if (saveError) return { ok: false, reason: "error" };
  return data.length ? { ok: true } : { ok: false, reason: "gone" };
}

/** How many active students each class has this year. */
export async function classSizes(year: number): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("sc_student_register").select("class_id").eq("academic_year", year).eq("status", "active").order("enrollment_id").range(from, to),
    20_000,
  );
  const sizes = new Map<string, number>();
  for (const r of rows) sizes.set(r.class_id, (sizes.get(r.class_id) ?? 0) + 1);
  return sizes;
}

/** Is this child on the register already? The form or the file was sent again after a lost answer: it would be billed twice. Null when it cannot be read. */
async function isRegistered(input: { fullName: string; guardianPhone: string; year: number }): Promise<boolean | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_student_register")
    .select("full_name")
    .eq("academic_year", input.year)
    .eq("status", "active")
    .in("guardian_phone", phoneForms(input.guardianPhone))
    .limit(100);
  if (error) return null;
  return data.some((r) => sameName(r.full_name ?? "", input.fullName));
}

export async function addStudent(input: {
  fullName: string;
  gender: "m" | "f";
  studentNo: string;
  classId: string;
  year: number;
  guardianName: string;
  guardianPhone: string;
  relation: string;
}): Promise<WriteResult & { studentId?: string }> {
  const supabase = await createClient();
  const known = await isRegistered(input);
  if (known !== false) return { ok: false, reason: known ? "exists" : "error" };
  const { data, error } = await supabase.rpc("sc_add_student", {
    p_full_name: input.fullName,
    p_gender: input.gender,
    p_student_no: input.studentNo,
    p_class: input.classId,
    p_year: input.year,
    p_guardian_name: input.guardianName,
    p_guardian_phone: input.guardianPhone,
    p_relation: input.relation,
  });
  const result = toResult(error);
  return result.ok && typeof data === "string" ? { ...result, studentId: data } : result;
}

/** The student's enrollment for the school year (the one sc_add_student just made). */
export async function enrollmentFor(studentId: string, year: number): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_enrollments")
    .select("id")
    .eq("student_id", studentId)
    .eq("academic_year", year)
    .maybeSingle();
  return error || !data ? null : data.id;
}

const PHOTO_BUCKET = "sc-student-photos";
const PHOTO_URL_SECONDS = 60 * 60;

/** Short-lived signed URLs for student photos (the bucket is private), keyed by path. */
export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, PHOTO_URL_SECONDS);
  if (error || !data) return {};
  const out: Record<string, string> = {};
  for (const item of data) if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  return out;
}

/** Records the uploaded photo on the student (owner/manager only, enforced in the database). */
export async function setStudentPhoto(studentId: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("sc_set_student_photo", { p_student_id: studentId });
  return !error;
}

/** Student numbers already used in this school, so an import can flag them before saving. */
export async function listStudentNumbers(): Promise<string[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("sc_students").select("student_no").not("student_no", "is", null).order("id").range(from, to),
    50_000,
  );
  return rows.flatMap((r) => (r.student_no ? [r.student_no] : []));
}

const PAGE = 1000;

/**
 * Today's attendance picture for the whole school: every active student's class, and
 * which of them already have an entry for `day`. Read in pages so big schools are complete.
 */
export async function attendanceToday(
  year: number,
  day: string,
): Promise<{ enrolled: { enrollmentId: string; classId: string }[]; marked: string[] }> {
  const supabase = await createClient();
  const enrolled: { enrollmentId: string; classId: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("sc_student_register")
      .select("enrollment_id, class_id")
      .eq("academic_year", year)
      .eq("status", "active")
      .order("enrollment_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load the register");
    enrolled.push(...data.map((r) => ({ enrollmentId: r.enrollment_id, classId: r.class_id })));
    if (data.length < PAGE) break;
  }
  const marked: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("sc_attendance")
      .select("enrollment_id")
      .eq("day", day)
      .order("enrollment_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load attendance");
    marked.push(...data.map((r) => r.enrollment_id));
    if (data.length < PAGE) break;
  }
  return { enrolled, marked };
}

export type RosterRowDTO = { enrollmentId: string; classId: string; rollNo: number | null; fullName: string };

/** Every active student of the school year (for the new-year move), read in pages. */
export async function listYearRoster(year: number): Promise<RosterRowDTO[]> {
  const supabase = await createClient();
  const PAGE = 1000;
  const out: RosterRowDTO[] = [];
  for (let from = 0; from < 20000; from += PAGE) {
    const { data, error } = await supabase
      .from("sc_student_register")
      .select("enrollment_id, class_id, roll_no, full_name")
      .eq("academic_year", year)
      .eq("status", "active")
      .order("enrollment_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load the register");
    out.push(...data.map((r) => ({ enrollmentId: r.enrollment_id, classId: r.class_id, rollNo: r.roll_no, fullName: r.full_name })));
    if (data.length < PAGE) break;
  }
  return out;
}

export type PromoteCounts = { promoted: number; repeated: number; left: number; graduated: number; already: number; notMoved: number; toYear: number };
export type PromoteResult = { ok: true; counts: PromoteCounts } | { ok: false; error: "errorRole" | "errorInput" | "errorClass" | "errorSave" };

/** Moves the school into the next year in one database call (owner/manager). Running it again skips students already moved. */
export async function promoteStudents(input: {
  fromYear: number;
  moves: { from: string; to: string | null }[];
  repeat: string[];
  leave: string[];
}): Promise<PromoteResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sc_promote_students", {
    p_from_year: input.fromYear,
    p_moves: input.moves,
    p_repeat: input.repeat,
    p_leave: input.leave,
  });
  if (error) {
    const m = error.message;
    if (m.includes("forbidden")) return { ok: false, error: "errorRole" };
    if (m.includes("class_not_found")) return { ok: false, error: "errorClass" };
    if (m.includes("bad_input") || m.includes("bad_year")) return { ok: false, error: "errorInput" };
    return { ok: false, error: "errorSave" };
  }
  const d = (data ?? {}) as Record<string, unknown>;
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
  return {
    ok: true,
    counts: {
      promoted: n("promoted"),
      repeated: n("repeated"),
      left: n("left"),
      graduated: n("graduated"),
      already: n("already"),
      notMoved: n("not_moved"),
      toYear: n("to_year"),
    },
  };
}

export type StudentProfileDTO = {
  studentId: string;
  fullName: string;
  studentNo: string | null;
  gender: string | null;
  photoPath: string | null;
  enrollmentId: string;
  academicYear: number;
  classId: string;
  classLabel: string;
  rollNo: number | null;
  status: string;
  guardianId: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  siblings: { studentId: string; fullName: string; classLabel: string }[];
  invoices: { invoiceId: string; periodKey: string; description: string; amount: number; paid: number; remaining: number; status: string; dueDate: string | null }[];
  receipts: { receiptId: string; receiptNo: number; amount: number; createdAt: string; periodKey: string; cancelled: boolean }[];
  attendance: { day: string; status: string }[];
  /** Every mark of this enrollment (this school year), for the year line. */
  yearAttendance: { day: string; status: string }[];
};

/** One student's page: latest enrollment, parent, brothers and sisters, fee bills, receipts and 30 days of attendance. */
export async function getStudentProfile(studentId: string, since: string): Promise<StudentProfileDTO | null> {
  const supabase = await createClient();
  const { data: reg, error } = await supabase
    .from("sc_student_register")
    .select("enrollment_id, academic_year, roll_no, class_id, grade, section, student_id, full_name, student_no, gender, status, guardian_id, guardian_name, guardian_phone, photo_path")
    .eq("student_id", studentId)
    .order("academic_year", { ascending: false })
    .limit(1);
  if (error) throw new Error("Could not load the student");
  const r = reg[0];
  if (!r) return null;

  const [siblings, invoices, attendance, yearAttendance] = await Promise.all([
    r.guardian_id
      ? supabase
          .from("sc_student_register")
          .select("student_id, full_name, grade, section")
          .eq("guardian_id", r.guardian_id)
          .eq("academic_year", r.academic_year)
          .neq("student_id", studentId)
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("sc_invoice_register")
      .select("invoice_id, period_key, description, amount, paid, remaining, status, due_date")
      .eq("student_id", studentId)
      .order("period_key", { ascending: false })
      .limit(60),
    supabase.from("sc_attendance").select("day, status").eq("enrollment_id", r.enrollment_id).gte("day", since).order("day").limit(60),
    // A school year has about 200 school days; one enrollment is one school year.
    supabase.from("sc_attendance").select("day, status").eq("enrollment_id", r.enrollment_id).order("day").limit(400),
  ]);
  if (siblings.error || invoices.error || attendance.error || yearAttendance.error) throw new Error("Could not load the student");

  const ids = invoices.data.map((i) => i.invoice_id);
  const receipts = ids.length
    ? await supabase
        .from("sc_receipt_details")
        .select("receipt_id, receipt_no, amount, created_at, period_key")
        .in("invoice_id", ids)
        .order("created_at", { ascending: false })
        .limit(10)
    : { data: [], error: null };
  if (receipts.error) throw new Error("Could not load the student");
  const cancelled = await listCancelledOfInvoices(ids);

  return {
    studentId: r.student_id,
    fullName: r.full_name,
    studentNo: r.student_no,
    gender: r.gender,
    photoPath: r.photo_path,
    enrollmentId: r.enrollment_id,
    academicYear: r.academic_year,
    classId: r.class_id,
    classLabel: `${r.grade} ${r.section}`,
    rollNo: r.roll_no,
    status: r.status,
    guardianId: r.guardian_id,
    guardianName: r.guardian_name,
    guardianPhone: r.guardian_phone,
    siblings: siblings.data.map((s) => ({ studentId: s.student_id, fullName: s.full_name, classLabel: `${s.grade} ${s.section}` })),
    invoices: invoices.data.map((i) => ({
      invoiceId: i.invoice_id,
      periodKey: i.period_key,
      description: i.description,
      amount: Number(i.amount),
      paid: Number(i.paid),
      remaining: Number(i.remaining),
      status: i.status,
      dueDate: i.due_date,
    })),
    receipts: receipts.data.map((x) => ({ receiptId: x.receipt_id, receiptNo: x.receipt_no, amount: Number(x.amount), createdAt: x.created_at, periodKey: x.period_key, cancelled: cancelled.has(x.receipt_id) })),
    attendance: attendance.data,
    yearAttendance: yearAttendance.data,
  };
}

export type AbsenceStudentDTO = {
  enrollmentId: string;
  studentId: string;
  fullName: string;
  classLabel: string;
  guardianName: string | null;
  guardianPhone: string | null;
};

/** Attendance marks of this school year since `since`, with the students they belong to (active this year). */
export async function attendanceSince(year: number, since: string): Promise<{
  marks: { enrollmentId: string; day: string; status: string }[];
  students: Map<string, AbsenceStudentDTO>;
  capped: boolean;
}> {
  const supabase = await createClient();
  // Two weeks of a school of 120 is already 1,200 marks, more than one answer holds.
  const CAP = 60_000;
  const [marks, reg] = await Promise.all([
    readPages(
      (from, to) =>
        supabase
          .from("sc_attendance")
          .select("enrollment_id, day, status")
          .gte("day", since)
          .order("day", { ascending: false })
          .order("id")
          .range(from, to),
      CAP,
    ),
    readPages(
      (from, to) =>
        supabase
          .from("sc_student_register")
          .select("enrollment_id, student_id, full_name, grade, section, guardian_name, guardian_phone")
          .eq("academic_year", year)
          .eq("status", "active")
          .order("enrollment_id")
          .range(from, to),
      20_000,
    ),
  ]);
  const students = new Map(
    reg.rows.map((r) => [
      r.enrollment_id,
      { enrollmentId: r.enrollment_id, studentId: r.student_id, fullName: r.full_name, classLabel: `${r.grade} ${r.section}`, guardianName: r.guardian_name, guardianPhone: r.guardian_phone },
    ]),
  );
  return {
    marks: marks.rows.filter((m) => students.has(m.enrollment_id)).map((m) => ({ enrollmentId: m.enrollment_id, day: m.day, status: m.status })),
    students,
    capped: marks.capped,
  };
}

export type FamilyStatementDTO = {
  guardianName: string | null;
  guardianPhone: string | null;
  children: {
    studentId: string;
    fullName: string;
    classLabel: string;
    bills: { invoiceId: string; periodKey: string; description: string; amount: number; remaining: number; dueDate: string | null }[];
  }[];
};

/** Every child of one parent this school year with their unpaid fee bills, for a printed family statement. */
export async function getFamilyStatement(guardianId: string, year: number): Promise<FamilyStatementDTO | null> {
  const supabase = await createClient();
  const { data: kids, error } = await supabase
    .from("sc_student_register")
    .select("student_id, full_name, grade, section, guardian_name, guardian_phone, sort_order")
    .eq("guardian_id", guardianId)
    .eq("academic_year", year)
    .order("sort_order")
    .limit(20);
  if (error) throw new Error("Could not load the family");
  if (kids.length === 0) return null;
  const { data: bills, error: billsError } = await supabase
    .from("sc_invoice_register")
    .select("invoice_id, student_id, period_key, description, amount, remaining, due_date")
    .in("student_id", kids.map((k) => k.student_id))
    .gt("remaining", 0)
    .order("period_key")
    .limit(200);
  if (billsError) throw new Error("Could not load the family");
  return {
    guardianName: kids[0].guardian_name,
    guardianPhone: kids[0].guardian_phone,
    children: kids.map((k) => ({
      studentId: k.student_id,
      fullName: k.full_name,
      classLabel: `${k.grade} ${k.section}`,
      bills: bills
        .filter((b) => b.student_id === k.student_id)
        .map((b) => ({ invoiceId: b.invoice_id, periodKey: b.period_key, description: b.description, amount: Number(b.amount), remaining: Number(b.remaining), dueDate: b.due_date })),
    })),
  };
}
