/**
 * Fee forecast: what the school can expect to collect week by week, and which families may need a reminder.
 *
 * Per FAMILY (one guardian, all their children), from the school's own invoices and receipts:
 * - late share: of the family's invoices that fell due at least a week ago, how many were not fully paid within
 *   7 days of the due date;
 * - part-payment share: how many of them were paid in more than one go, or are still part-paid;
 * - what is still owed on those older invoices.
 * Tier (a plain rule, nothing learned): "on time" (late share <= 25% and nothing old still owed), "may need a
 * reminder" (late share >= 60%, or something old still owed with late share >= 40% or part-payment share >= 50%),
 * otherwise "usual". A family with no older invoice yet has no tier.
 * Each tier's payment curve (share of the amount paid by N weeks after the due date) comes from the same older
 * invoices; the expected money in a week is what open invoices should reach by the end of that week on their
 * family's curve, minus what is already paid.
 *
 * The tier is for the owner and managers only: never shown to teachers or parents, never printed, never put in a
 * message. Wording is "may need a reminder", never anything harsher.
 */
export type ForecastInvoice = {
  id: string;
  /** Family key: the guardian's phone, else the student. */
  family: string;
  familyName: string;
  phone: string | null;
  student: string;
  amount: number;
  /** Paid so far. */
  paid: number;
  /** YYYY-MM-DD, or null (no due date: left out of the forecast). */
  dueDate: string | null;
};
export type ForecastReceipt = { invoiceId: string; amount: number; /** Addis Ababa day, YYYY-MM-DD */ day: string };
export type Tier = "on_time" | "usual" | "reminder" | "new";

export const MIN_WEEK = -4;
export const MAX_WEEK = 12;
const DAY = 86_400_000;

function dayNo(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
}
function isoOf(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}
/** Monday of the week that holds `iso`. */
export function weekStart(iso: string): string {
  const n = dayNo(iso);
  const dow = (new Date(n * DAY).getUTCDay() + 6) % 7; // Monday 0
  return isoOf(n - dow);
}
/** Whole weeks between the due day and `iso` (week 0 = the 7 days from the due day), clamped. */
export function weekAfterDue(due: string, iso: string): number {
  const w = Math.floor((dayNo(iso) - dayNo(due)) / 7);
  return Math.max(MIN_WEEK, Math.min(MAX_WEEK, w));
}
const r2 = (x: number) => Math.round(x * 100) / 100;

type Family = { key: string; name: string; phone: string | null; students: Set<string> };
export type FamilyTier = { family: string; name: string; phone: string | null; children: number; tier: Tier; owed: number };
/** curve[k - MIN_WEEK] = share of the amount paid by the end of week k after the due date (0..1, never falls). */
export type Curve = number[];

export type Forecast = {
  weekStart: string;
  /** Expected to come in this week (from what was open on Monday), paid so far this week. */
  thisWeek: { expected: number; paid: number };
  /** The next weeks after this one: expected per week. */
  nextWeeks: { weekStart: string; expected: number }[];
  tiers: Record<Exclude<Tier, "new">, number> & { new: number };
  /** Families that may need a reminder and still owe, most owed first. */
  reminders: FamilyTier[];
  /** Older invoices the curves were learned from. */
  basis: number;
};

function curveFrom(invoices: ForecastInvoice[], receipts: Map<string, ForecastReceipt[]>): Curve | null {
  const total = invoices.reduce((s, i) => s + i.amount, 0);
  if (invoices.length === 0 || total <= 0) return null;
  const paidBy = new Array(MAX_WEEK - MIN_WEEK + 1).fill(0);
  for (const inv of invoices) {
    for (const rc of receipts.get(inv.id) ?? []) paidBy[weekAfterDue(inv.dueDate!, rc.day) - MIN_WEEK] += rc.amount;
  }
  let run = 0;
  return paidBy.map((p) => {
    run += p;
    return Math.min(1, run / total);
  });
}

function shareAt(curve: Curve, week: number): number {
  if (week < MIN_WEEK) return 0;
  return curve[Math.min(MAX_WEEK, week) - MIN_WEEK];
}

export function feeForecast(
  invoices: ForecastInvoice[],
  receipts: ForecastReceipt[],
  today: string,
  weeksAhead = 4,
): Forecast | null {
  const thisMonday = weekStart(today);
  const byInvoice = new Map<string, ForecastReceipt[]>();
  for (const rc of receipts) {
    const list = byInvoice.get(rc.invoiceId) ?? [];
    list.push(rc);
    byInvoice.set(rc.invoiceId, list);
  }
  const withDue = invoices.filter((i) => i.dueDate && i.amount > 0);
  // Older: fell due at least a week before this Monday, so a full week of paying time has passed.
  const older = withDue.filter((i) => dayNo(i.dueDate!) + 7 <= dayNo(thisMonday));

  const families = new Map<string, Family>();
  for (const i of invoices) {
    const f = families.get(i.family) ?? { key: i.family, name: i.familyName, phone: i.phone, students: new Set<string>() };
    f.students.add(i.student);
    families.set(i.family, f);
  }

  const tierOf = new Map<string, Tier>();
  for (const f of families.values()) {
    const mine = older.filter((i) => i.family === f.key);
    if (mine.length === 0) {
      tierOf.set(f.key, "new");
      continue;
    }
    let late = 0;
    let parts = 0;
    let owed = 0;
    for (const i of mine) {
      const rcs = byInvoice.get(i.id) ?? [];
      const inTime = rcs.filter((r) => dayNo(r.day) <= dayNo(i.dueDate!) + 7).reduce((s, r) => s + r.amount, 0);
      if (inTime < i.amount - 0.005) late += 1;
      if (rcs.length > 1 || (i.paid > 0 && i.paid < i.amount - 0.005)) parts += 1;
      owed += Math.max(0, i.amount - i.paid);
    }
    const lateShare = late / mine.length;
    const partShare = parts / mine.length;
    const tier: Tier =
      lateShare >= 0.6 || (owed > 0.005 && (lateShare >= 0.4 || partShare >= 0.5))
        ? "reminder"
        : lateShare <= 0.25 && owed <= 0.005
          ? "on_time"
          : "usual";
    tierOf.set(f.key, tier);
  }

  const pooled = curveFrom(older, byInvoice);
  if (!pooled) return null; // needs at least one finished fee period
  const curves = new Map<Tier, Curve>();
  for (const t of ["on_time", "usual", "reminder"] as const) {
    const set = older.filter((i) => tierOf.get(i.family) === t);
    curves.set(t, (set.length >= 3 ? curveFrom(set, byInvoice) : null) ?? pooled);
  }
  curves.set("new", pooled);

  const paidBefore = (inv: ForecastInvoice, day: string) =>
    (byInvoice.get(inv.id) ?? []).filter((r) => dayNo(r.day) < dayNo(day)).reduce((s, r) => s + r.amount, 0);

  /**
   * Money an invoice should bring in during the 7 days from `from`: the part of its amount its family's curve
   * adds in that stretch (so a long-overdue invoice whose curve has gone flat adds nothing), never more than is
   * still unpaid.
   */
  const expectedIn = (inv: ForecastInvoice, from: string, paidSoFar: number) => {
    const curve = curves.get(tierOf.get(inv.family) ?? "new")!;
    const due = dayNo(inv.dueDate!);
    const end = Math.floor((dayNo(from) + 6 - due) / 7);
    const prev = Math.floor((dayNo(from) - 1 - due) / 7);
    const add = inv.amount * (shareAt(curve, end) - shareAt(curve, prev));
    return Math.max(0, Math.min(inv.amount - paidSoFar, add));
  };

  let expectedThis = 0;
  let paidThis = 0;
  for (const inv of withDue) {
    const before = paidBefore(inv, thisMonday);
    if (before < inv.amount - 0.005) expectedThis += expectedIn(inv, thisMonday, before);
  }
  for (const rc of receipts) if (dayNo(rc.day) >= dayNo(thisMonday) && dayNo(rc.day) <= dayNo(today)) paidThis += rc.amount;

  // Later weeks: start from what is paid now and roll the expectation forward week by week.
  const projected = new Map<string, number>();
  for (const inv of withDue) {
    const before = paidBefore(inv, thisMonday);
    projected.set(inv.id, Math.max(inv.paid, before + expectedIn(inv, thisMonday, before)));
  }
  const nextWeeks: Forecast["nextWeeks"] = [];
  for (let w = 1; w <= weeksAhead; w++) {
    const from = isoOf(dayNo(thisMonday) + 7 * w);
    let sum = 0;
    for (const inv of withDue) {
      const got = projected.get(inv.id)!;
      if (got >= inv.amount - 0.005) continue;
      const add = expectedIn(inv, from, got);
      projected.set(inv.id, got + add);
      sum += add;
    }
    nextWeeks.push({ weekStart: from, expected: r2(sum) });
  }

  const tiers = { on_time: 0, usual: 0, reminder: 0, new: 0 };
  const reminders: FamilyTier[] = [];
  for (const f of families.values()) {
    const tier = tierOf.get(f.key)!;
    tiers[tier] += 1;
    if (tier !== "reminder") continue;
    const owed = r2(invoices.filter((i) => i.family === f.key).reduce((s, i) => s + Math.max(0, i.amount - i.paid), 0));
    if (owed > 0) reminders.push({ family: f.key, name: f.name, phone: f.phone, children: f.students.size, tier, owed });
  }
  reminders.sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name));

  return {
    weekStart: thisMonday,
    thisWeek: { expected: r2(expectedThis), paid: r2(paidThis) },
    nextWeeks,
    tiers,
    reminders,
    basis: older.length,
  };
}
