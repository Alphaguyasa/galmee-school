"use client";

import { startTransition, useActionState } from "react";
import { useTranslations } from "next-intl";
import { addStudentAction, editStudentAction } from "@/actions/students";
import { BirrInput } from "@/components/galmee/birr-input";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { StudentEditDTO } from "@/server/dal/student-edit";
import { steady } from "@/lib/galmee/steady";

export function StudentForm({
  classes,
  defaultClass,
  canEnterOpening = false,
  student,
}: {
  classes: { id: string; label: string }[];
  defaultClass?: string;
  /** Owner/manager: the optional balance from before, saved with the student. */
  canEnterOpening?: boolean;
  /** The student to change; without it the form adds one. */
  student?: StudentEditDTO;
}) {
  const t = useTranslations("students");
  const [state, action, pending] = useActionState(steady(student ? editStudentAction : addStudentAction), undefined);
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        // Not `action={...}`: React would empty the form after a refused save (a number already taken, a wrong phone).
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {student ? <input type="hidden" name="student" value={student.studentId} /> : null}
      <div className="grid gap-2">
        <Label htmlFor="classId">{t("class")}</Label>
        <Select id="classId" name="classId" defaultValue={student?.classId ?? defaultClass} required>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
        {student ? <p className="text-sm text-muted-foreground">{t("classHint")}</p> : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="fullName">{t("fullName")}</Label>
        <Input id="fullName" name="fullName" defaultValue={student?.fullName} autoComplete="off" maxLength={120} required />
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="gender">{t("gender")}</Label>
          <Select id="gender" name="gender" defaultValue={student?.gender ?? undefined} required>
            <option value="f">{t("female")}</option>
            <option value="m">{t("male")}</option>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="studentNo">{t("studentNo")}</Label>
          <Input id="studentNo" name="studentNo" defaultValue={student?.studentNo ?? undefined} autoComplete="off" maxLength={30} />
        </div>
      </div>
      <fieldset className="grid gap-4 border-t pt-4">
        <legend className="pr-2 text-sm font-semibold">{t("parent")}</legend>
        <div className="grid gap-2">
          <Label htmlFor="guardianName">{t("parentName")}</Label>
          <Input id="guardianName" name="guardianName" defaultValue={student?.guardian?.name} autoComplete="off" maxLength={120} required />
        </div>
        <div className="grid grid-cols-2 items-end gap-3">
          <div className="grid gap-2">
            <Label htmlFor="guardianPhone">{t("parentPhone")}</Label>
            <Input id="guardianPhone" name="guardianPhone" defaultValue={student?.guardian?.phone} type="tel" autoComplete="off" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="relation">{t("relation")}</Label>
            <Select id="relation" name="relation" defaultValue={student?.guardian?.relation ?? "parent"} required>
              <option value="parent">{t("relationParent")}</option>
              <option value="mother">{t("relationMother")}</option>
              <option value="father">{t("relationFather")}</option>
              <option value="guardian">{t("relationGuardian")}</option>
              <option value="other">{t("relationOther")}</option>
            </Select>
          </div>
        </div>
        {student?.guardian ? (
          <p className="text-sm text-muted-foreground">
            {student.siblings > 0 ? `${t("parentShared", { count: student.siblings })} ` : ""}
            {t("parentPhoneHint")}
          </p>
        ) : null}
      </fieldset>
      {canEnterOpening ? (
        <div className="grid gap-2 border-t pt-4">
          <Label htmlFor="opening">{t("opening")}</Label>
          <BirrInput id="opening" name="opening" unitLabel={t("openingUnit")} aria-describedby="opening-hint" />
          <p id="opening-hint" className="text-sm text-muted-foreground">
            {t("openingHint")}
          </p>
        </div>
      ) : null}
      <FormFeedback state={state} t={t} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t(student ? "saveChanges" : "addStudent")}
      </Button>
    </form>
  );
}
