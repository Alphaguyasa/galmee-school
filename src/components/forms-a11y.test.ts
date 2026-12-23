// @vitest-environment jsdom
/**
 * Accessibility check for the school forms: each form is rendered the way
 * its page renders it, in all three languages, and run through axe-core's
 * WCAG 2.1 A/AA rules (labels, names, ids, roles). Colour contrast is checked
 * on the tokens by src/lib/galmee/contrast.test.ts.
 */
import { createElement, type FC, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import om from "../../messages/om.json";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { AttendanceForm } from "./attendance-form";
import { ClassForm } from "./class-form";
import { DiscountRuleForm } from "./discount-forms";
import { FamilyPaymentForm } from "./family-payment-form";
import { FeePlanForm, PaymentForm } from "./fee-forms";
import { LessonHoursForm } from "./lesson-hours-form";
import { TimetableEditor } from "./timetable-editor";
import { MarksForm, SubjectForm } from "./marks-forms";
import { NoticeMaker } from "./notice-maker";
import { OpeningBalanceForm } from "./opening-balance-form";

// Forms post to server actions and use the app router; the check only renders them.
vi.mock("@/actions/timetable", () => ({ saveWeekAction: async () => null, saveHoursAction: async () => null }));
vi.mock("@/actions/students", () => ({ addClassAction: async () => undefined }));
vi.mock("@/actions/fees", () => ({
  addFeePlanAction: async () => undefined,
  addOpeningBalanceAction: async () => undefined,
  generateInvoicesAction: async () => undefined,
  previewInvoicesAction: async () => ({ ok: false, error: "errorPreview" }),
  sendRemindersAction: async () => undefined,
}));
vi.mock("@/actions/marks", () => ({
  addSubjectAction: async () => undefined,
  assignTeacherAction: async () => undefined,
  notifyReportCardsAction: async () => undefined,
  removeTeacherAction: async () => undefined,
  saveMarksAction: async () => undefined,
}));
vi.mock("@/actions/discounts", () => ({
  assignDiscountAction: async () => undefined,
  refreshSiblingsAction: async () => undefined,
  saveDiscountRuleAction: async () => undefined,
}));
vi.mock("@/actions/attendance", () => ({ saveAttendanceAction: async () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/" }));

const MESSAGES = { en, am, om } as const;
const LANGS = ["en", "am", "om"] as const;
const Intl = NextIntlClientProvider as unknown as FC<{ locale: string; messages: object; timeZone: string; children?: ReactNode }>;
const GRADES = ["1", "2", "3"];

const cases: [string, () => ReactElement][] = [
  ["ClassForm", () => createElement(ClassForm)],
  ["FeePlanForm", () => createElement(FeePlanForm, { grades: GRADES })],
  ["PaymentForm", () => createElement(PaymentForm, { invoiceId: "inv1", remaining: 150000, backHref: "/fees", backLabel: "Back" })],
  [
    "FamilyPaymentForm",
    () =>
      createElement(FamilyPaymentForm, {
        bills: [{ invoiceId: "inv1", studentId: "s1", fullName: "Hana Tesfaye", classLabel: "5 A", description: "Monthly fee", periodKey: "2019-04", dueDate: null, remaining: 1500, period: "Tahsas 2019" }],
      }),
  ],
  ["LessonHoursForm", () => createElement(LessonHoursForm, { start: [{ period: 1, starts: "08:00", ends: "08:40" }] })],
  [
    "TimetableEditor",
    () =>
      createElement(TimetableEditor, {
        classId: "c1", start: [{ classId: "c1", weekday: 0, period: 1, subjectId: "s1", teacherId: null, teacherName: "Tola" }], others: [{ classId: "c2", weekday: 0, period: 1, subjectId: "s1", teacherId: null, teacherName: "Tola" }],
        subjects: [{ id: "s1", name: "Maths" }], teachers: ["Tola"], subjectTeacher: {}, classNames: { c2: "5 B" }, periods: 2,
      }),
  ],
  ["NoticeMaker", () => createElement(NoticeMaker, { school: "Hope School", today: "2026-12-23" })],
  ["OpeningBalanceForm", () => createElement(OpeningBalanceForm, { enrollmentId: "e1", studentName: "Hana Tesfaye" })],
  ["DiscountRuleForm", () => createElement(DiscountRuleForm)],
  ["SubjectForm", () => createElement(SubjectForm, { grades: GRADES })],
  [
    "MarksForm",
    () =>
      createElement(MarksForm, {
        subjectId: "s1",
        term: 1,
        maxMark: 100,
        rows: [
          { enrollmentId: "e1", rollNo: 1, fullName: "Hana Tesfaye", mark: 87 },
          { enrollmentId: "e2", rollNo: 2, fullName: "Lelise Gemechu", mark: null },
        ],
      }),
  ],
  [
    "AttendanceForm",
    () =>
      createElement(AttendanceForm, {
        day: "2026-12-21",
        rows: [
          { enrollmentId: "e1", rollNo: 1, fullName: "Hana Tesfaye", status: "present", saved: true },
          { enrollmentId: "e2", rollNo: 2, fullName: "Lelise Gemechu", status: "absent", saved: true },
        ],
      }),
  ],
];

const render = (el: ReactElement, lang: (typeof LANGS)[number]) =>
  renderToStaticMarkup(createElement(Intl, { locale: lang, messages: MESSAGES[lang], timeZone: "Africa/Addis_Ababa" }, el));

describe("school forms pass axe (WCAG 2.1 A/AA, contrast checked on the tokens)", () => {
  for (const [name, el] of cases) {
    it(name, async () => {
      for (const lang of LANGS) {
        const html = render(el(), lang);
        expect(html, `${name} (${lang}) renders a field`).toMatch(/<(input|select|textarea)\b/);
        expect(await axeViolations(html, lang), `${name} (${lang})`).toEqual([]);
      }
    });
  }
});
