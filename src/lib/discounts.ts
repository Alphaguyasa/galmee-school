import { plainNumber } from "@/lib/galmee/typed-number";

/**
 * Sibling and scholarship discounts: rules the school sets once (a percentage or a fixed amount off a fee), given to
 * students by hand, or to brothers and sisters automatically (the child in the highest class pays in full).
 * The database checks everything again; these helpers shape the screen and its answers.
 */
export const DISCOUNT_KINDS = ["sibling", "staff_child", "scholarship", "sponsor", "custom"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

export type DiscountRule = {
  id: string;
  name: string;
  kind: DiscountKind;
  pct: number | null;
  amount: number | null;
  priority: number;
  active: boolean;
  /** Students who have it now. */
  students: number;
};

export function canManageDiscounts(role: string): boolean {
  return role === "owner" || role === "manager";
}

export function isDiscountKind(value: unknown): value is DiscountKind {
  return typeof value === "string" && (DISCOUNT_KINDS as readonly string[]).includes(value);
}

/** Scholarships and sponsors need a note (who pays, which office) when given to a student. */
export function needsNote(kind: DiscountKind): boolean {
  return kind === "scholarship" || kind === "sponsor";
}

export type RuleInput = { name: string; kind: DiscountKind; pct: number | null; amount: number | null; priority: number };

/** Form fields -> a rule, or the message key of the first problem. "20", "20%", "1,500" are all read. */
export function parseRuleInput(raw: {
  name: unknown;
  kind: unknown;
  type: unknown;
  value: unknown;
  priority?: unknown;
}): { ok: true; rule: RuleInput } | { ok: false; error: string } {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length < 2 || name.length > 60) return { ok: false, error: "errorName" };
  if (!isDiscountKind(raw.kind)) return { ok: false, error: "errorKind" };
  const text = typeof raw.value === "string" ? plainNumber(raw.value.replace(/%/g, "")) : "";
  const value = /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
  const type = raw.type === "amount" ? "amount" : raw.type === "pct" ? "pct" : null;
  if (!type || !(value > 0)) return { ok: false, error: "errorValue" };
  if (type === "pct" && value > 100) return { ok: false, error: "errorValue" };
  if (type === "amount" && value > 1_000_000) return { ok: false, error: "errorValue" };
  const p = raw.priority === undefined || raw.priority === "" ? 100 : Number(raw.priority);
  if (!Number.isInteger(p) || p < 0 || p > 1000) return { ok: false, error: "errorPriority" };
  return {
    ok: true,
    rule: { name, kind: raw.kind, pct: type === "pct" ? value : null, amount: type === "amount" ? value : null, priority: p },
  };
}

/** Database error message -> message key on the discounts screen. */
export function discountErrorKey(message: string | undefined): string {
  const m = message ?? "";
  if (m.includes("forbidden")) return "errorRole";
  if (m.includes("bad_name")) return "errorName";
  if (m.includes("bad_value") || m.includes("bad_kind")) return "errorValue";
  if (m.includes("rule_not_found")) return "errorNotFound";
  if (m.includes("note_required")) return "errorNote";
  if (m.includes("already_assigned")) return "errorAlready";
  if (m.includes("student_not_found")) return "errorStudent";
  if (m.includes("sibling_is_automatic")) return "errorSiblingAuto";
  return "errorSave";
}

export type SiblingRefresh = { added: number; removed: number; excluded: number; rule: boolean };

export function parseSiblingRefresh(data: unknown): SiblingRefresh | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  const added = n(d.added);
  const removed = n(d.removed);
  const excluded = n(d.excluded);
  if (added === null || removed === null || excluded === null || typeof d.rule !== "boolean") return null;
  return { added, removed, excluded, rule: d.rule };
}

/** A bill's discount snapshot -> what the receipt shows, or null when nothing was taken off. */
export function toInvoiceDiscount(
  row: { discount_amount: number | string | null; discount_rule_name: string | null } | null,
): { name: string; amount: number } | null {
  if (!row) return null;
  const amount = Number(row.discount_amount ?? 0);
  if (!(amount > 0)) return null;
  return { name: (row.discount_rule_name ?? "").trim(), amount: Math.round(amount * 100) / 100 };
}
