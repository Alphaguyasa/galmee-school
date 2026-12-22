import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardianChange, samePhone, type Guardian } from "@/lib/guardian-change";
import { createClient } from "@/lib/supabase/server";

export type StudentEditDTO = {
  studentId: string;
  fullName: string;
  gender: string | null;
  studentNo: string | null;
  status: string;
  enrollmentId: string;
  academicYear: number;
  classId: string;
  classLabel: string;
  guardian: Guardian | null;
  /** How many other children here share this parent: a changed name or phone reaches them too. */
  siblings: number;
};

/** One student as the office may change them: the newest enrollment and the parent record. */
export async function getStudentForEdit(studentId: string): Promise<StudentEditDTO | null> {
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("sc_students")
    .select("id, full_name, gender, student_no, status, guardian_id")
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw new Error("Could not load the student");
  if (!s) return null;
  const [enrollment, guardian, siblings] = await Promise.all([
    supabase
      .from("sc_student_register")
      .select("enrollment_id, academic_year, class_id, grade, section")
      .eq("student_id", studentId)
      .order("academic_year", { ascending: false })
      .limit(1),
    s.guardian_id
      ? supabase.from("sc_guardians").select("id, full_name, phone, relation").eq("id", s.guardian_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    s.guardian_id
      ? supabase.from("sc_students").select("id", { count: "exact", head: true }).eq("guardian_id", s.guardian_id).neq("id", studentId)
      : Promise.resolve({ count: 0, error: null }),
  ]);
  if (enrollment.error || guardian.error || siblings.error) throw new Error("Could not load the student");
  const e = enrollment.data[0];
  if (!e) return null;
  const g = guardian.data;
  return {
    studentId: s.id,
    fullName: s.full_name,
    gender: s.gender,
    studentNo: s.student_no,
    status: s.status,
    enrollmentId: e.enrollment_id,
    academicYear: e.academic_year,
    classId: e.class_id,
    classLabel: `${e.grade} ${e.section}`,
    guardian: g ? { id: g.id, name: g.full_name, phone: g.phone, relation: g.relation } : null,
    siblings: siblings.count ?? 0,
  };
}

/** The parent record in this school that already has this number, in any spelling the database allows. */
async function guardianByPhone(phone: string): Promise<string | null> {
  const digits = phone.replace(/\D/g, "").slice(-9);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_guardians")
    .select("id, phone")
    .in("phone", [`0${digits}`, `+251${digits}`])
    .limit(2);
  if (error) throw new Error("Could not check the phone number");
  return data.find((g) => samePhone(g.phone, phone))?.id ?? null;
}

export type StudentChange = {
  fullName: string;
  gender: "m" | "f";
  studentNo: string | null;
  classId: string;
  guardianName: string;
  guardianPhone: string;
  relation: string;
};
export type StudentChangeResult = "ok" | "number_taken" | "failed";

/** Saves the changed parts, the parent first (so the student never points at a parent that was not saved). */
export async function changeStudent(before: StudentEditDTO, input: StudentChange): Promise<StudentChangeResult> {
  const supabase = await createClient();
  const plan = guardianChange(
    before.guardian,
    { name: input.guardianName, phone: input.guardianPhone, relation: input.relation },
    await guardianByPhone(input.guardianPhone),
  );

  let guardianId = before.guardian?.id ?? null;
  if (plan.kind === "move") guardianId = plan.guardianId;
  if (plan.kind === "create") {
    const { data, error } = await supabase
      .from("sc_guardians")
      .insert({ full_name: plan.values.name, phone: plan.values.phone, relation: plan.values.relation })
      .select("id")
      .single();
    if (error) return "failed";
    guardianId = data.id;
  }
  if (plan.kind === "update") {
    const { data, error } = await supabase
      .from("sc_guardians")
      .update({
        full_name: plan.values.name,
        phone: plan.values.phone,
        relation: plan.values.relation,
        ...(plan.dropTelegram ? { telegram_chat_id: null } : {}),
      })
      .eq("id", plan.guardianId)
      .select("id")
      .maybeSingle();
    if (error || !data) return "failed";
  }

  const { data: saved, error: studentError } = await supabase
    .from("sc_students")
    .update({ full_name: input.fullName, gender: input.gender, student_no: input.studentNo, guardian_id: guardianId })
    .eq("id", before.studentId)
    .select("id")
    .maybeSingle();
  if (studentError) return studentError.code === "23505" ? "number_taken" : "failed";
  if (!saved) return "failed";

  if (input.classId !== before.classId) {
    // The next free number in the new class; bills, marks and attendance stay with the enrollment.
    const { data: last, error: rollError } = await supabase
      .from("sc_enrollments")
      .select("roll_no")
      .eq("class_id", input.classId)
      .eq("academic_year", before.academicYear)
      .not("roll_no", "is", null)
      .order("roll_no", { ascending: false })
      .limit(1);
    if (rollError) return "failed";
    const { data, error } = await supabase
      .from("sc_enrollments")
      .update({ class_id: input.classId, roll_no: (last[0]?.roll_no ?? 0) + 1 })
      .eq("id", before.enrollmentId)
      .select("id")
      .maybeSingle();
    if (error || !data) return "failed";
  }
  return "ok";
}

/** Marks a student as having left the school, or back again. Bills, receipts and marks stay. */
export async function setStudentStatus(studentId: string, status: "active" | "left"): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sc_students")
    .update({ status })
    .eq("id", studentId)
    .in("status", ["active", "left"])
    .select("id")
    .maybeSingle();
  return !error && Boolean(data);
}

export type StudentDiscountDTO = { id: string; ruleName: string; auto: boolean };

/** Discounts this student has now, by rule name (only rules switched on). Empty when they cannot be read. */
export async function listStudentDiscounts(studentId: string): Promise<StudentDiscountDTO[]> {
  // sc_student_discounts is newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data, error } = await supabase
    .from("sc_student_discounts")
    .select("id, source, sc_discount_rules(name, active)")
    .eq("student_id", studentId)
    .eq("active", true)
    .eq("excluded", false)
    .limit(20);
  if (error) return [];
  return (data as unknown as { id: string; source: string; sc_discount_rules: { name: string; active: boolean } | null }[]).flatMap((d) =>
    d.sc_discount_rules?.active ? [{ id: d.id, ruleName: d.sc_discount_rules.name, auto: d.source === "auto_sibling" }] : [],
  );
}
