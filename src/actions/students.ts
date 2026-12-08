"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentSchoolYear } from "@/lib/school-year";
import { getSession } from "@/server/dal/session";
import { addOpeningBalance } from "@/server/dal/fees";
import { addStudent, createClass, enrollmentFor, listClasses, setStudentPhoto } from "@/server/dal/students";
import { importPayloadSchema, type ImportStudent } from "@/lib/student-import";
import { z } from "zod";
import { classSchema, formToObject, openingAmountSchema, studentSchema } from "@/server/validation";
import type { FormState } from "./auth";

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

export async function addStudentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();

  const parsed = studentSchema.safeParse(
    formToObject(formData, ["fullName", "gender", "studentNo", "classId", "guardianName", "guardianPhone", "relation"]),
  );
  // Balance from before (owner/manager only): checked before the student is added, so a typo adds nothing.
  const rawOpening = String(formData.get("opening") ?? "").replace(/[,\s]/g, "");
  const opening = rawOpening === "" || profile.role === "staff" ? null : openingAmountSchema.safeParse(rawOpening);
  if (opening && !opening.success) return { error: "errorOpeningAmount" };
  if (!parsed.success) {
    const phoneIssue = parsed.error.issues.some((i) => i.path[0] === "guardianPhone");
    return { error: phoneIssue ? "errorPhone" : "errorRequired" };
  }

  const year = currentSchoolYear();
  const result = await addStudent({ ...parsed.data, year });
  if (!result.ok) return { error: result.reason === "duplicate" ? "errorStudentNoTaken" : "errorSave" };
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
 * Owner or manager only. A row whose student number is already taken is skipped, not overwritten.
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
        else if (result.reason === "duplicate") duplicates++;
        else failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, worker));
  if (added > 0) revalidatePath("/students", "layout");
  return { ok: true, added, duplicates, failed };
}
