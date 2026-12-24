import "server-only";
import { readPages } from "@/lib/read-pages";
import type { LessonTime, Slot } from "@/lib/timetable";
import { createClient } from "@/lib/supabase/server";

/** The timetable of every class, or the lessons of one teacher in all of them. */
export async function listSlots(teacherId?: string): Promise<Slot[]> {
  const db = await createClient();
  const { rows } = await readPages(
    (a, b) => {
      const slots = db.from("sc_timetable_slots").select("class_id, weekday, period, subject_id, teacher_id, teacher_name");
      return (teacherId ? slots.eq("teacher_id", teacherId) : slots).order("id").range(a, b);
    },
    20_000,
  );
  return rows.map((r) => ({ classId: r.class_id, weekday: r.weekday, period: r.period, subjectId: r.subject_id, teacherId: r.teacher_id, teacherName: r.teacher_name }));
}

export async function listLessonTimes(): Promise<LessonTime[]> {
  const { data, error } = await (await createClient()).from("sc_lesson_times").select("period, starts, ends").order("period");
  if (error) throw new Error("Could not load the lesson times");
  return data.map((t) => ({ period: t.period, starts: t.starts.slice(0, 5), ends: t.ends.slice(0, 5) }));
}

export type TimetableError = "errorRole" | "errorSubject" | "errorOverlap" | "errorTimes" | "errorLocked" | "errorSave";
function errorOf(message: string): TimetableError {
  if (/^forbidden/.test(message)) return "errorRole";
  if (/^bad_subject/.test(message)) return "errorSubject";
  if (/^times_overlap/.test(message)) return "errorOverlap";
  if (/^bad_times/.test(message)) return "errorTimes";
  if (/^(locked|paused)$/.test(message.trim())) return "errorLocked";
  return "errorSave";
}

/** Replaces the whole week of one class. */
export async function saveTimetable(classId: string, slots: Omit<Slot, "classId">[]): Promise<TimetableError | null> {
  const { error } = await (await createClient()).rpc("sc_save_timetable", {
    p_class: classId,
    p_slots: slots.map((s) => ({ weekday: s.weekday, period: s.period, subject: s.subjectId, teacher: s.teacherId, teacher_name: s.teacherName })),
  });
  return error ? errorOf(error.message) : null;
}

export async function saveLessonTimes(times: LessonTime[]): Promise<TimetableError | null> {
  const { error } = await (await createClient()).rpc("sc_save_lesson_times", { p_times: times });
  return error ? errorOf(error.message) : null;
}
