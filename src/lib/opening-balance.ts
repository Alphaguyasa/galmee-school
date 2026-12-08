/**
 * Balances from before: what each student already owed when the school moved
 * from its notebook to the app. Entered once per student for the school year;
 * after that it is a normal fee the parent pays with a receipt.
 */

export type OpeningStudent = { enrollmentId: string; rollNo: number | null; fullName: string };
export type OpeningEntry = { enrollmentId: string; amount: number; remaining: number };

export type OpeningRow = OpeningStudent & { entered: OpeningEntry | null };

/** The class list with each student's entered balance (if any), and the totals so far. */
export function openingRows(students: OpeningStudent[], entries: OpeningEntry[]) {
  const byEnrollment = new Map(entries.map((e) => [e.enrollmentId, e]));
  const rows: OpeningRow[] = students.map((s) => ({ ...s, entered: byEnrollment.get(s.enrollmentId) ?? null }));
  const done = rows.filter((r) => r.entered);
  const cents = (n: number) => Math.round(n * 100);
  return {
    rows,
    enteredCount: done.length,
    waitingCount: rows.length - done.length,
    totalEntered: done.reduce((sum, r) => sum + cents(r.entered!.amount), 0) / 100,
    stillOwed: done.reduce((sum, r) => sum + cents(r.entered!.remaining), 0) / 100,
  };
}

/** Database errors of sc_add_opening_balance, as message keys. */
export function openingErrorKey(message: string | undefined): "errorRole" | "errorAmount" | "errorNote" | "errorNotFound" | "errorAlready" | "errorSave" {
  const m = message ?? "";
  if (m.includes("forbidden")) return "errorRole";
  if (m.includes("bad_amount")) return "errorAmount";
  if (m.includes("bad_note")) return "errorNote";
  if (m.includes("enrollment_not_found")) return "errorNotFound";
  if (m.includes("already_entered")) return "errorAlready";
  return "errorSave";
}
