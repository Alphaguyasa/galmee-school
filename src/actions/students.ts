"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentSchoolYear } from "@/lib/school-year";
import { getSession } from "@/server/dal/session";
import { addOpeningBalance } from "@/server/dal/fees";
import { addStudent, createClass, enrollmentFor, hideClass, listClasses, renameClass, type ClassChange, promoteStudents, setStudentPhoto, type PromoteResult } from "@/server/dal/students";
import { changeStudent, getStudentForEdit, setStudentStatus } from "@/server/dal/student-edit";
import { promotionPlan } from "@/lib/promotion";
import { importPayloadSchema, type ImportStudent } from "@/lib/student-import";
import { z } from "zod";
import { classSchema, formToObject, openingAmountSchema, studentSchema } from "@/server/validation";
import type { FormState } from "./auth";
import { plainNumber } from "@/lib/galmee/typed-number";

export async function addClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };

  const parsed = classSchema.safeParse(formToObject(formData, ["grade", "section"]));
  if (!parsed.success) return { error: "errorClassRequired" };

  const result = await createClass(parsed.data);
  if (!result.ok) return { error: result.reason === "duplicate" ? "errorClassDuplicate" : "errorSave" };
  revalidatePath("/students", "layout");
  return { info: "classAdded" };
}

const CLASS_ERRORS: Record<Extract<ClassChange, { ok: false }>["reason"], string> = {
  duplicate: "errorClassDuplicate",
  fee: "errorClassFee",
  subject: "errorClassSubject",
  students: "errorClassStudents",
  gone: "errorSave",
  error: "errorSave",
};

/** Owner or manager: change a class's grade or section name. */
export async function renameClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const id = z.uuid().safeParse(formData.get("id"));
  const parsed = classSchema.safeParse(formToObject(formData, ["grade", "section"]));
  if (!id.success || !parsed.success) return { error: "errorClassRequired" };
  const result = await renameClass(id.data, parsed.data);
  if (!result.ok) return { error: CLASS_ERRORS[result.reason] };
  revalidatePath("/", "layout");
  return { info: "classSaved" };
}

/** Owner or manager: hide a class that has no students this year. */
export async function hideClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "errorSave" };
  const result = await hideClass(id.data, currentSchoolYear());
  if (!result.ok) return { error: CLASS_ERRORS[result.reason] };
  revalidatePath("/", "layout");
  return { info: "classHidden" };
}

export async function addStudentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();

  const parsed = studentSchema.safeParse(
    formToObject(formData, ["fullName", "gender", "studentNo", "classId", "guardianName", "guardianPhone", "relation"]),
  );
  // Balance from before (owner/manager only): checked before the student is added, so a typo adds nothing.
  const rawOpening = plainNumber(String(formData.get("opening") ?? "").trim());
  const opening = rawOpening === "" || profile.role === "staff" ? null : openingAmountSchema.safeParse(rawOpening);
  if (opening && !opening.success) return { error: "errorOpeningAmount" };
  if (!parsed.success) {
    const phoneIssue = parsed.error.issues.some((i) => i.path[0] === "guardianPhone");
    return { error: phoneIssue ? "errorPhone" : "errorRequired" };
  }

  const year = currentSchoolYear();
  const result = await addStudent({ ...parsed.data, year });
  if (!result.ok) return { error: result.reason === "duplicate" ? "errorStudentNoTaken" : result.reason === "exists" ? "errorStudentExists" : "errorSave" };
  let openingFailed = false;
  if (opening?.success) {
    const enrollment = result.studentId ? await enrollmentFor(result.studentId, year) : null;
    openingFailed = !enrollment || !(await addOpeningBalance(enrollment, opening.data, null)).ok;
    revalidatePath("/fees", "layout");
  }
  revalidatePath("/students", "layout");
  redirect(
    `/students/new?class=${parsed.data.classId}&added=${crypto.randomUUID().slice(0, 8)}${openingFailed ? "&opening=failed" : ""}`,
  );
}

/** Owner or manager: correct a student's name, number, class or parent. */
export async function editStudentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const id = z.uuid().safeParse(formData.get("student"));
  if (!id.success) return { error: "errorSave" };
  const parsed = studentSchema.safeParse(
    formToObject(formData, ["fullName", "gender", "studentNo", "classId", "guardianName", "guardianPhone", "relation"]),
  );
  if (!parsed.success) {
    return { error: parsed.error.issues.some((i) => i.path[0] === "guardianPhone") ? "errorPhone" : "errorRequired" };
  }
  const before = await getStudentForEdit(id.data);
  if (!before) return { error: "errorSave" };
  if (parsed.data.classId !== before.classId && !(await listClasses()).some((c) => c.id === parsed.data.classId)) return { error: "errorRequired" };
  const result = await changeStudent(before, { ...parsed.data, studentNo: parsed.data.studentNo || null });
  // Even a half-saved change (the parent, not the number) must show as it now is.
  revalidatePath("/", "layout");
  if (result !== "ok") return { error: result === "number_taken" ? "errorStudentNoTaken" : "errorSave" };
  redirect(`/students/${id.data}`);
}

/** Owner or manager: the student left the school, or is back. */
export async function setStudentStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const parsed = z.object({ student: z.uuid(), status: z.enum(["active", "left"]) }).safeParse({ student: formData.get("student"), status: formData.get("status") });
  if (!parsed.success || !(await setStudentStatus(parsed.data.student, parsed.data.status))) return { error: "errorSave" };
  revalidatePath("/", "layout");
  redirect(`/students/${parsed.data.student}`);
}

/** Called after the browser uploaded the photo to storage; links it to the student. */
export async function setStudentPhotoAction(studentId: string): Promise<{ ok: boolean }> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { ok: false };
  const id = z.uuid().safeParse(studentId);
  if (!id.success) return { ok: false };
  const ok = await setStudentPhoto(id.data);
  if (ok) revalidatePath("/students/id-cards");
  return { ok };
}

export type ImportResult =
  | { ok: true; added: number; duplicates: number; failed: number }
  | { ok: false; error: "errorRole" | "errorImportInvalid" };

/**
 * Adds the checked rows one by one through the same database call as the single-student form.
 * Owner or manager only. A student who is already on the register, or whose number is taken, is skipped, not overwritten.
 */
export async function importStudentsAction(rows: ImportStudent[]): Promise<ImportResult> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { ok: false, error: "errorRole" };

  const parsed = importPayloadSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, error: "errorImportInvalid" };
  const classIds = new Set((await listClasses()).map((c) => c.id));
  if (parsed.data.some((r) => !classIds.has(r.classId))) return { ok: false, error: "errorImportInvalid" };

  const year = currentSchoolYear();
  let added = 0;
  let duplicates = 0;
  let failed = 0;
  // Rows of one class go in file order, so roll numbers follow the file; up to five classes
  // are added side by side, which keeps a 500-row file well inside the time limit.
  const byClass = new Map<string, ImportStudent[]>();
  for (const row of parsed.data) byClass.set(row.classId, [...(byClass.get(row.classId) ?? []), row]);
  const queue = [...byClass.values()];
  const worker = async () => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      for (const row of group) {
        const result = await addStudent({ ...row, year });
        if (result.ok) added++;
        else if (result.reason !== "error") duplicates++;
        else failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, worker));
  if (added > 0) revalidatePath("/students", "layout");
  return { ok: true, added, duplicates, failed };
}

const promoteInput = z.object({
  fromYear: z.number().int(),
  moves: z.array(z.object({ from: z.uuid(), to: z.uuid().nullable() })).min(1).max(300),
  choices: z.record(z.uuid(), z.enum(["moves", "repeats", "leaves"])),
  confirmed: z.literal(true),
});

/** Owner or manager: move the school into the next year. Only last year or this year can be moved from. */
export async function promoteStudentsAction(input: unknown): Promise<PromoteResult> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { ok: false, error: "errorRole" };
  const parsed = promoteInput.safeParse(input);
  if (!parsed.success || Object.keys(parsed.data.choices).length > 5000) return { ok: false, error: "errorInput" };
  const current = currentSchoolYear();
  if (parsed.data.fromYear !== current && parsed.data.fromYear !== current - 1) return { ok: false, error: "errorInput" };

  const active = (await listClasses()).map((c) => c.id);
  const plan = promotionPlan(
    parsed.data.moves.map((m) => m.from),
    parsed.data.moves,
    parsed.data.choices,
    active,
  );
  if (!plan.ok) return { ok: false, error: "errorClass" };
  const result = await promoteStudents({ fromYear: parsed.data.fromYear, moves: plan.moves, repeat: plan.repeat, leave: plan.leave });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
