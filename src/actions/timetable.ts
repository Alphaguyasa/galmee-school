"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_PERIODS } from "@/lib/timetable";
import { listStaff } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { saveLessonTimes, saveTimetable, type TimetableError } from "@/server/dal/timetable";

const period = z.number().int().min(1).max(MAX_PERIODS);
const weekSchema = z.object({
  classId: z.uuid(),
  slots: z.array(z.object({ weekday: z.number().int().min(0).max(6), period, subjectId: z.uuid(), teacher: z.string().trim().max(80) })).max(7 * MAX_PERIODS),
});
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const timesSchema = z.array(z.object({ period, starts: clock, ends: clock })).max(MAX_PERIODS);

const mayWrite = async () => ["owner", "manager"].includes((await getSession()).profile.role);

/** Saves the week of one class; null when it is saved. A teacher typed like the name of a person with an account is that person. */
export async function saveWeekAction(input: unknown): Promise<TimetableError | null> {
  if (!(await mayWrite())) return "errorRole";
  const parsed = weekSchema.safeParse(input);
  if (!parsed.success) return "errorSave";
  const staff = new Map((await listStaff()).map((p) => [p.fullName.trim().toLocaleLowerCase(), p.userId]));
  const error = await saveTimetable(
    parsed.data.classId,
    parsed.data.slots.map(({ teacher, ...s }) => ({ ...s, teacherId: staff.get(teacher.toLocaleLowerCase()) ?? null, teacherName: teacher.length < 2 ? null : teacher })),
  );
  if (error) return error;
  revalidatePath("/timetable");
  return null;
}

/** Saves the hours of the lessons, the same for every class and day. */
export async function saveHoursAction(input: unknown): Promise<TimetableError | null> {
  if (!(await mayWrite())) return "errorRole";
  const parsed = timesSchema.safeParse(input);
  if (!parsed.success || parsed.data.some((t) => t.ends <= t.starts)) return "errorTimes";
  const error = await saveLessonTimes(parsed.data);
  if (error) return error;
  revalidatePath("/timetable");
  return null;
}
