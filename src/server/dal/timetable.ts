import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPages } from "@/lib/read-pages";
import type { LessonTime, Slot } from "@/lib/timetable";
import { createClient } from "@/lib/supabase/server";

// Not in the generated types until the timetable is on the live database; before that nothing here is shown.
const untyped = async () => (await createClient()) as unknown as SupabaseClient;

/** Whether this database has the timetable. */
export const hasTimetable = cache(async (): Promise<boolean> => {
  const { error } = await (await untyped()).from("sc_lesson_times").select("period").limit(1);
  return !error;
});

type SlotRow = { class_id: string; weekday: number; period: number; subject_id: string; teacher_id: string | null; teacher_name: string | null };

/** The timetable of every class. */
export async function listSlots(): Promise<Slot[]> {
  const db = await untyped();
  const { rows } = await readPages<SlotRow>(
    (a, b) =>
      db.from("sc_timetable_slots").select("class_id, weekday, period, subject_id, teacher_id, teacher_name").order("id").range(a, b) as unknown as PromiseLike<{ data: SlotRow[] | null; error: { message: string } | null }>,
    20_000,
  );
  return rows.map((r) => ({ classId: r.class_id, weekday: r.weekday, period: r.period, subjectId: r.subject_id, teacherId: r.teacher_id, teacherName: r.teacher_name }));
}

export async function listLessonTimes(): Promise<LessonTime[]> {
  const { data, error } = await (await untyped()).from("sc_lesson_times").select("period, starts, ends").order("period");
  if (error) throw new Error("Could not load the lesson times");
  return (data as { period: number; starts: string; ends: string }[]).map((t) => ({ period: t.period, starts: t.starts.slice(0, 5), ends: t.ends.slice(0, 5) }));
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
  const { error } = await (await untyped()).rpc("sc_save_timetable", {
    p_class: classId,
    p_slots: slots.map((s) => ({ weekday: s.weekday, period: s.period, subject: s.subjectId, teacher: s.teacherId, teacher_name: s.teacherName })),
  });
  return error ? errorOf(error.message) : null;
}

export async function saveLessonTimes(times: LessonTime[]): Promise<TimetableError | null> {
  const { error } = await (await untyped()).rpc("sc_save_lesson_times", { p_times: times });
  return error ? errorOf(error.message) : null;
}
