"use server";

import { revalidatePath } from "next/cache";
import { currentSchoolYear } from "@/lib/school-year";
import {
  assignTeacherSubject,
  createSubject, deleteSubject, updateSubject,
  getSubject,
  listStaff,
  queueReportCardNotices,
  removeTeacherSubject,
  saveMarks,
} from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import {
  formToObject,
  marksEntriesSchema,
  marksFormSchema,
  removeTeacherSubjectSchema,
  reportCardNoticeSchema,
  subjectEditSchema, subjectSchema,
  teacherSubjectSchema,
} from "@/server/validation";
import type { FormState } from "./auth";
import { getTranslations } from "next-intl/server";
import type { TapAnswer } from "@/components/galmee/tap-form";

const MARK_PREFIX = "mark_";

export async function addSubjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };

  const parsed = subjectSchema.safeParse(formToObject(formData, ["name", "grade", "maxMark"]));
  if (!parsed.success) return { error: "errorSubject" };

  const { ok } = await createSubject({ ...parsed.data, grade: parsed.data.grade || null });
  if (!ok) return { error: "errorSave" };
  revalidatePath("/marks", "layout");
  return { info: "subjectAdded" };
}

/** Owner or manager: rename a subject or change what it is out of. */
export async function editSubjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const parsed = subjectEditSchema.safeParse(formToObject(formData, ["id", "name", "maxMark"]));
  if (!parsed.success) return { error: "errorSubject" };
  const result = await updateSubject(parsed.data.id, parsed.data);
  if (result !== "ok") return { error: result === "has_marks" ? "subjectHasMarks" : "errorSave" };
  revalidatePath("/marks", "layout");
  return { info: "subjectSaved" };
}

/** Owner or manager: remove a subject added by mistake. */
export async function removeSubjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const id = subjectEditSchema.shape.id.safeParse(formData.get("id"));
  if (!id.success) return { error: "errorSave" };
  const result = await deleteSubject(id.data);
  if (result !== "ok") return { error: result === "has_marks" ? "subjectHasMarks" : "errorSave" };
  revalidatePath("/marks", "layout");
  return undefined;
}

export async function saveMarksAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await getSession();

  const form = marksFormSchema.safeParse(formToObject(formData, ["subjectId", "term"]));
  if (!form.success) return { error: "errorSave" };

  const entries = marksEntriesSchema.safeParse(
    [...formData.entries()]
      .filter(([k, v]) => k.startsWith(MARK_PREFIX) && typeof v === "string" && v.trim() !== "")
      .map(([k, mark]) => ({ enrollmentId: k.slice(MARK_PREFIX.length), mark })),
  );
  if (!entries.success) return { error: "errorMark" };

  // RLS limits the subject to this school; the out-of-range check needs its maximum.
  const subject = await getSubject(form.data.subjectId);
  if (!subject) return { error: "errorSave" };
  if (entries.data.some((e) => e.mark > subject.maxMark)) return { error: "errorMark" };

  const result = await saveMarks(subject.id, form.data.term, entries.data);
  if (!result.ok) return { error: result.reason === "not_your_subject" ? "errorNotYourSubject" : result.reason === "read_only" ? "errorLocked" : "errorSave" };
  revalidatePath("/marks");
  return { info: result.locked > 0 ? "savedSomeLocked" : "saved" };
}

/** Owner/manager: let a staff member enter marks for a subject. */
export async function assignTeacherAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };

  const parsed = teacherSubjectSchema.safeParse(formToObject(formData, ["userId", "subjectId"]));
  if (!parsed.success) return { error: "errorTeacher" };

  // Only staff need a subject: the owner and managers can already enter every mark.
  const member = (await listStaff()).find((p) => p.userId === parsed.data.userId);
  if (!member || member.role !== "staff") return { error: "errorTeacher" };

  const result = await assignTeacherSubject(parsed.data.userId, parsed.data.subjectId);
  if (!result.ok) return { error: result.reason === "duplicate" ? "errorTeacherTwice" : "errorSave" };
  revalidatePath("/marks", "layout");
  return { info: "teacherAdded" };
}

/** Owner/manager: take a subject away from a teacher. */
export async function removeTeacherAction(formData: FormData): Promise<TapAnswer> {
  const { profile } = await getSession();
  if (profile.role === "staff") return;
  const parsed = removeTeacherSubjectSchema.safeParse(formToObject(formData, ["id"]));
  if (!parsed.success) return;
  const result = await removeTeacherSubject(parsed.data.id);
  revalidatePath("/marks", "layout");
  return result.ok ? undefined : { error: (await getTranslations("marks"))("errorSave") };
}

export type NoticeState =
  | { error: string }
  | { telegram: number; sms: number; noContact: number; already: number; noMarks: number }
  | undefined;

export async function notifyReportCardsAction(_prev: NoticeState, formData: FormData): Promise<NoticeState> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return { error: "errorRole" };

  const parsed = reportCardNoticeSchema.safeParse(formToObject(formData, ["classId", "term"]));
  if (!parsed.success) return { error: "errorSave" };

  const result = await queueReportCardNotices(parsed.data.classId, currentSchoolYear(), parsed.data.term);
  if (!result.ok) return { error: result.reason === "forbidden" ? "errorRole" : "errorNotify" };
  return {
    telegram: result.telegram,
    sms: result.sms,
    noContact: result.noContact,
    already: result.already,
    noMarks: result.noMarks,
  };
}
