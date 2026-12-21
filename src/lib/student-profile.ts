/** The figures on a student's page, worked out from their fee bills and attendance marks. */
export type ProfileInvoice = { invoiceId: string; periodKey: string; amount: number; paid: number; remaining: number; status: string; dueDate: string | null };
export type ProfileAttendance = { day: string; status: string };

export function feeSummary(invoices: ProfileInvoice[], today: string) {
  const cents = (n: number) => Math.round(n * 100) / 100;
  const owed = cents(invoices.reduce((s, i) => s + Math.max(0, i.remaining), 0));
  const paid = cents(invoices.reduce((s, i) => s + Math.max(0, i.paid), 0));
  const billed = cents(invoices.reduce((s, i) => s + i.amount, 0));
  const overdue = invoices.filter((i) => i.remaining > 0 && i.dueDate !== null && i.dueDate < today).length;
  return { owed, paid, billed, overdue, open: invoices.filter((i) => i.remaining > 0).length };
}

/** Newest bill first; unpaid ones before paid ones of the same period. */
export function orderInvoices<T extends ProfileInvoice>(invoices: T[]): T[] {
  return [...invoices].sort((a, b) => b.periodKey.localeCompare(a.periodKey) || Number(b.remaining > 0) - Number(a.remaining > 0));
}

/** Days marked in the window, and how many of them absent or late (a day not marked is not counted). */
export function attendanceSummary(marks: ProfileAttendance[], from: string, to: string) {
  const inWindow = marks.filter((m) => m.day >= from && m.day <= to);
  const absentDays = inWindow.filter((m) => m.status === "absent").map((m) => m.day).sort().reverse();
  return {
    marked: inWindow.length,
    present: inWindow.filter((m) => m.status === "present").length,
    absent: absentDays.length,
    late: inWindow.filter((m) => m.status === "late").length,
    lastAbsent: absentDays[0] ?? null,
  };
}

export type TermLine = { term: number; average: number; rank: number; size: number };

/** The student's own line from each term's class ranks (terms 1..n in order); terms without marks are left out. */
export function termLines(
  ranksByTerm: Record<string, { average: number; rank: number; classSize: number }>[],
  enrollmentId: string,
): TermLine[] {
  return ranksByTerm.flatMap((ranks, i) => {
    const r = ranks[enrollmentId];
    return r ? [{ term: i + 1, average: Math.round(r.average * 10) / 10, rank: r.rank, size: r.classSize }] : [];
  });
}
