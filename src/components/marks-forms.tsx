"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Send, X } from "lucide-react";
import {
  addSubjectAction,
  assignTeacherAction,
  notifyReportCardsAction,
  removeTeacherAction,
  saveMarksAction,
} from "@/actions/marks";
import { KeptForm } from "@/components/galmee/kept-form";
import { useClassEntries } from "@/components/use-class-entries";
import { FormFeedback } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { marksArgs, readMarks, waitingMarks } from "@/lib/class-offline";
import { useBilling } from "@/lib/galmee/use-billing";
import { steady } from "@/lib/galmee/steady";
import { TapForm } from "@/components/galmee/tap-form";

export function SubjectForm({ grades }: { grades: string[] }) {
  const t = useTranslations("marks");
  const [state, action, pending] = useActionState(steady(addSubjectAction), undefined);
  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="name">{t("subjectName")}</Label>
        <Input id="name" name="name" placeholder={t("subjectNameExample")} maxLength={80} required />
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="grade">{t("subjectGrade")}</Label>
          <Select id="grade" name="grade" defaultValue="">
            <option value="">{t("allGrades")}</option>
            {grades.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="maxMark">{t("maxMark")}</Label>
          <Input id="maxMark" name="maxMark" inputMode="decimal" autoComplete="off" defaultValue="100" required />
        </div>
      </div>
      <FormFeedback state={state} t={t} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t("addSubject")}
      </Button>
    </KeptForm>
  );
}

/** Owner/manager: give a staff member a subject they may enter marks for. */
export function AssignTeacherForm({
  teachers,
  subjects,
}: {
  teachers: { userId: string; fullName: string }[];
  subjects: { id: string; name: string; grade: string | null }[];
}) {
  const t = useTranslations("marks");
  const [state, action, pending] = useActionState(steady(assignTeacherAction), undefined);
  return (
    <KeptForm action={action} emptyWhen={state?.info ? state : null} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="userId">{t("teacher")}</Label>
        <Select id="userId" name="userId" required defaultValue="">
          <option value="" disabled>
            {t("pickTeacher")}
          </option>
          {teachers.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.fullName}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="subjectId">{t("subject")}</Label>
        <Select id="subjectId" name="subjectId" required defaultValue="">
          <option value="" disabled>
            {t("pickSubject")}
          </option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.grade ? `${s.name} · ${s.grade}` : s.name}
            </option>
          ))}
        </Select>
      </div>
      <FormFeedback state={state} t={t} />
      <Button type="submit" size="lg" variant="outline" disabled={pending} aria-busy={pending}>
        {t("addTeacher")}
      </Button>
    </KeptForm>
  );
}

/** Small remove button beside a teacher's name on the subjects screen. */
export function RemoveTeacherButton({ id, label }: { id: string; label: string }) {
  return (
    <TapForm action={removeTeacherAction}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        aria-label={label}
        className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </button>
    </TapForm>
  );
}

export type MarkRow = { enrollmentId: string; rollNo: number | null; fullName: string; mark: number | null };

/** The marks of one subject and term; works without network (see useClassEntries). */
export function MarksForm({
  subjectId,
  term,
  maxMark,
  rows,
}: {
  subjectId: string;
  term: number;
  maxMark: number;
  rows: MarkRow[];
}) {
  const t = useTranslations("marks");
  const { locked } = useBilling();
  const known = Object.fromEntries(rows.flatMap((r) => (r.mark === null ? [] : [[r.enrollmentId, String(r.mark)]])));
  const { entries, set, state, setState, pending, save } = useClassEntries({
    start: known,
    saved: known,
    waiting: (list) => waitingMarks(list, subjectId, term, rows.map((r) => r.enrollmentId)),
    rpc: "sc_save_marks",
    args: (e) => marksArgs(subjectId, term, e),
    send: (e) => {
      const form = new FormData();
      form.set("subjectId", subjectId);
      form.set("term", String(term));
      for (const [id, mark] of Object.entries(e)) form.set(`mark_${id}`, mark);
      return saveMarksAction(undefined, form);
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const typed = readMarks(entries, maxMark);
        if (typed) save(typed);
        else setState({ error: "errorMark" });
      }}
      className="grid gap-4"
    >
      <ul className="border-t">
        {rows.map((r) => (
          <li key={r.enrollmentId} className="grid min-h-14 grid-cols-[2.75rem_1fr_6rem] items-center border-b">
            <span className="num flex h-full items-center justify-center border-r-2 border-margin text-sm text-muted-foreground">
              {r.rollNo ?? ""}
            </span>
            <label htmlFor={`mark_${r.enrollmentId}`} className="truncate py-2 pl-3 font-semibold">
              {r.fullName}
            </label>
            <Input
              id={`mark_${r.enrollmentId}`}
              inputMode="decimal"
              autoComplete="off"
              pattern="\d{1,4}(\.\d{1,2})?"
              value={entries[r.enrollmentId] ?? ""}
              onChange={(e) => set(r.enrollmentId, e.target.value)}
              aria-describedby="mark-out-of"
              className="num text-right"
            />
          </li>
        ))}
      </ul>
      <p id="mark-out-of" className="num text-sm text-muted-foreground">
        {t("outOf", { max: maxMark })}
      </p>
      <FormFeedback state={locked ? { error: "errorLocked" } : state} t={t} />
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4">
        <Button type="submit" size="lg" className="w-full md:w-auto" disabled={pending || locked} aria-busy={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/** Owner/manager: tell every parent of the class that this term's report card is ready. */
export function NotifyReportCardsForm({ classId, term }: { classId: string; term: number }) {
  const t = useTranslations("marks");
  const [state, action, pending] = useActionState(steady(notifyReportCardsAction), undefined);
  return (
    <KeptForm action={action} className="grid gap-2 border-l-2 border-margin py-1 pl-4 print:hidden">
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="term" value={term} />
      <h2 className="font-semibold">{t("notifyHeading")}</h2>
      <p className="text-sm text-muted-foreground">{t("notifyHint")}</p>
      <Button type="submit" variant="outline" disabled={pending} aria-busy={pending} className="justify-self-start">
        <Send className="size-4" aria-hidden />
        {t("notifyButton")}
      </Button>
      {state && "error" in state ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
      {state && "telegram" in state ? (
        <div role="status" className="grid gap-1 rounded-md bg-accent p-3 text-sm">
          <p className="font-semibold">{t("notifySent", { telegram: state.telegram, sms: state.sms })}</p>
          {state.already > 0 ? <p>{t("notifyAlready", { count: state.already })}</p> : null}
          {state.noMarks > 0 ? <p>{t("notifyNoMarks", { count: state.noMarks })}</p> : null}
          {state.noContact > 0 ? <p>{t("notifyNoContact", { count: state.noContact })}</p> : null}
        </div>
      ) : null}
    </KeptForm>
  );
}
