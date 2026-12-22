/** One paper note per student who owes, with every unpaid bill on it, oldest first. */
export type SlipBill = { studentId: string; rollNo: number | null; fullName: string; guardianName: string | null; periodKey: string; description: string; remaining: number; dueDate: string | null };
export type FeeSlip = { studentId: string; rollNo: number | null; fullName: string; guardianName: string | null; bills: { key: string; periodKey: string; description: string; remaining: number }[]; total: number };

export function feeSlips(bills: readonly SlipBill[]): FeeSlip[] {
  const by = new Map<string, FeeSlip>();
  for (const b of [...bills].sort((x, y) => (x.dueDate ?? "9999").localeCompare(y.dueDate ?? "9999") || x.periodKey.localeCompare(y.periodKey))) {
    if (!(b.remaining > 0)) continue;
    const slip = by.get(b.studentId) ?? { studentId: b.studentId, rollNo: b.rollNo, fullName: b.fullName, guardianName: b.guardianName, bills: [], total: 0 };
    slip.bills.push({ key: `${b.periodKey}-${slip.bills.length}`, periodKey: b.periodKey, description: b.description, remaining: b.remaining });
    slip.total = Math.round((slip.total + b.remaining) * 100) / 100;
    by.set(b.studentId, slip);
  }
  return [...by.values()].sort((a, b) => (a.rollNo ?? 9999) - (b.rollNo ?? 9999) || a.fullName.localeCompare(b.fullName));
}
