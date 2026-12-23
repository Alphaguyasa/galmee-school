/** Messages to parents from the school's own phone: a child who is not at school today, and fees still to pay, and the results of a term. One per parent, all children in it. */
import { formatEthDay, type EthLang } from "@/lib/galmee/eth-calendar";
import { shareAmount } from "@/lib/galmee/balance-share";
import type { PhoneMessage } from "@/lib/galmee/phone-messages";

export const MESSAGE_LANGS = ["am", "om", "en"] as const;
export type Child = { studentId: string; fullName: string; classLabel: string; guardianName: string | null; guardianPhone: string | null };

const clip = (s: string, n: number) => (s.trim().length > n ? `${s.trim().slice(0, n - 1)}…` : s.trim());
const digits = (phone: string | null) => (phone ?? "").replace(/\D/g, "").replace(/^251/, "0");

/** Children who share a parent's phone in one group; a child without a phone stands alone. */
function byParent<T extends Child>(rows: readonly T[]): { key: string; rows: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const key = digits(r.guardianPhone) || `student:${r.studentId}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups].map(([key, list]) => ({ key, rows: list }));
}

const names = <T extends Child>(rows: readonly T[]) => [...new Map(rows.map((r) => [r.studentId, `${clip(r.fullName, 40)} (${r.classLabel})`])).values()].join(", ");
const parentOf = (rows: readonly Child[]) => rows.find((r) => r.guardianName)?.guardianName ?? null;

const ABSENT: Record<EthLang, (school: string, who: string, day: string, many: boolean) => string> = {
  am: (s, who, day) => `${s}፦ ${who} ዛሬ ${day} በትምህርት ቤት አልተገኙም። እባክዎ ምክንያቱን ያሳውቁን። እናመሰግናለን።`,
  om: (s, who, day) => `${s}: ${who} har'a, ${day}, mana barumsaatti hin argamne. Maaloo sababa isaa nu beeksisaa. Galatoomaa.`,
  en: (s, who, day, many) => `${s}: ${who} ${many ? "are" : "is"} not at school today, ${day}. Please let us know why. Thank you.`,
};

export function absentMessages(school: string, lang: EthLang, day: string, absent: readonly Child[]): PhoneMessage[] {
  return byParent(absent).map(({ key, rows }) => {
    const who = names(rows);
    return {
      key: `absent:${key}:${day}:${rows.map((r) => r.studentId.slice(-6)).sort().join("")}`,
      name: parentOf(rows) ?? who,
      detail: who,
      phone: rows[0].guardianPhone,
      text: ABSENT[lang](clip(school, 60), who, formatEthDay(day, lang, false), new Set(rows.map((r) => r.studentId)).size > 1),
    };
  });
}

export type OpenBill = Child & { remaining: number; dueDate: string | null };

const FEES: Record<EthLang, { owe: (school: string, amount: string) => string; due: (day: string) => string; late: (day: string) => string; paid: string }> = {
  am: { owe: (s, a) => `${s}፦ ያልተከፈለ የትምህርት ቤት ክፍያ ${a} ብር።`, due: (d) => `የመክፈያ ቀን ${d}።`, late: (d) => `የመክፈያው ቀን ${d} ነበር።`, paid: "ከፍለው ከሆነ ይቅርታ፤ ደረሰኙን ያሳዩን። እናመሰግናለን።" },
  om: { owe: (s, a) => `${s}: kaffaltii mana barumsaa hin kaffalamne birrii ${a}.`, due: (d) => `Guyyaan kaffaltii ${d}.`, late: (d) => `Guyyaan kaffaltii ${d} ture.`, paid: "Yoo kaffaltanii jiraattan dhiifama; nagahee nutti agarsiisaa. Galatoomaa." },
  en: { owe: (s, a) => `${s}: school fees still to pay ${a} birr.`, due: (d) => `Pay by ${d}.`, late: (d) => `They were due on ${d}.`, paid: "If you have paid, sorry; please show us the receipt. Thank you." },
};

export type FeeMessage = PhoneMessage & { late: boolean; total: number };

/** Everyone who owes, those past their day first and among them the largest sum. The first day to pay is the one that is said. */
export function feeMessages(school: string, lang: EthLang, today: string, bills: readonly OpenBill[], detail: (total: number, who: string) => string): FeeMessage[] {
  return byParent(bills.filter((b) => b.remaining > 0))
    .map(({ key, rows }): FeeMessage => {
      const w = FEES[lang];
      const total = rows.reduce((s, r) => s + Math.round(r.remaining * 100), 0) / 100;
      const first = rows.map((r) => r.dueDate).filter((d): d is string => d !== null).sort()[0] ?? null;
      const late = first !== null && first < today;
      const perChild = new Map<string, { name: string; cents: number }>();
      for (const r of rows) perChild.set(r.studentId, { name: `${clip(r.fullName, 40)} (${r.classLabel})`, cents: (perChild.get(r.studentId)?.cents ?? 0) + Math.round(r.remaining * 100) });
      const list = [...perChild.values()];
      const who = list.length === 1 ? list[0].name : list.map((c) => `${c.name} ${shareAmount(c.cents / 100)}`).join(", ");
      return {
        // Another sum or another month is another message.
        key: `fees:${key}:${total}:${today.slice(0, 7)}`,
        name: parentOf(rows) ?? list.map((c) => c.name).join(", "),
        detail: detail(total, list.map((c) => c.name).join(", ")),
        phone: rows[0].guardianPhone,
        text: [w.owe(clip(school, 60), shareAmount(total)), `${who}.`, first ? (late ? w.late : w.due)(formatEthDay(first, lang, false)) : null, w.paid].filter(Boolean).join(" "),
        late,
        total,
      };
    })
    .sort((a, b) => Number(b.late) - Number(a.late) || b.total - a.total || a.name.localeCompare(b.name));
}

export type ChildResult = Child & { average: number; rank: number; classSize: number };

const RESULTS: Record<EthLang, { open: (school: string, term: number) => string; child: (who: string, average: string, rank: number, size: number) => string; close: string }> = {
  am: { open: (s, n) => `${s}፦ የወሰነ ትምህርት ${n} ውጤት።`, child: (w, a, r, z) => `${w}፦ አማካይ ${a}፣ ደረጃ ከ${z} ${r}ኛ።`, close: "የውጤት ካርዱን ከትምህርት ቤት ይውሰዱ። እናመሰግናለን።" },
  om: { open: (s, n) => `${s}: qabxii semisteera ${n}.`, child: (w, a, r, z) => `${w}: giddugaleessa ${a}, sadarkaa ${z} keessaa ${r}ffaa.`, close: "Kaardii qabxii mana barumsaa irraa fudhadhaa. Galatoomaa." },
  en: { open: (s, n) => `${s}: results of term ${n}.`, child: (w, a, r, z) => `${w}: average ${a}, rank ${r} of ${z}.`, close: "Please collect the report card at the school. Thank you." },
};

/** Average and rank as on the report card. A child without marks is not in the list; the caller leaves it out. */
export function resultMessages(school: string, lang: EthLang, year: number, term: number, results: readonly ChildResult[]): PhoneMessage[] {
  const w = RESULTS[lang];
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return byParent(results).map(({ key, rows }) => ({
    // A corrected mark is another message.
    key: `results:${key}:${year}-${term}:${rows.map((r) => `${r.studentId.slice(-6)}${r.average}/${r.rank}`).sort().join("")}`,
    name: parentOf(rows) ?? names(rows),
    detail: rows.map((r) => `${clip(r.fullName, 40)}: ${num.format(r.average)}`).join(", "),
    phone: rows[0].guardianPhone,
    text: [w.open(clip(school, 60), term), ...rows.map((r) => w.child(`${clip(r.fullName, 40)} (${r.classLabel})`, num.format(r.average), r.rank, r.classSize)), w.close].join(" "),
  }));
}

export type PaidLine = { receiptNo: number; fullName: string; classLabel: string; what: string; amount: number };

const PAID: Record<EthLang, { got: (school: string, amount: string, day: string) => string; no: (numbers: string) => string; left: (amount: string) => string; close: string }> = {
  am: { got: (s, a, d) => `${s}፦ ${a} ብር ተቀብለናል፣ ${d}።`, no: (n) => `የደረሰኝ ቁጥር ${n}።`, left: (a) => `ከዚህ ክፍያ የቀረ ${a} ብር።`, close: "እናመሰግናለን።" },
  om: { got: (s, a, d) => `${s}: birrii ${a} fudhanneerra, ${d}.`, no: (n) => `Lakk. nagahee ${n}.`, left: (a) => `Kaffaltii kana irraa kan hafe birrii ${a}.`, close: "Galatoomaa." },
  en: { got: (s, a, d) => `${s}: we received ${a} birr on ${d}.`, no: (n) => `Receipt No. ${n}.`, left: (a) => `Still to pay on this bill: ${a} birr.`, close: "Thank you." },
};

/** A fee receipt as text: the sum, what each part was for and the receipt numbers. `remaining` is what was open on the bill after this payment. */
export function paidText(school: string, lang: EthLang, day: string, lines: readonly PaidLine[], remaining = 0): string {
  const w = PAID[lang];
  const total = lines.reduce((s, l) => s + Math.round(l.amount * 100), 0) / 100;
  const parts = lines.map((l) => `${clip(l.fullName, 40)} (${l.classLabel}): ${clip(l.what, 60)}${lines.length > 1 ? ` ${shareAmount(l.amount)}` : ""}`);
  return [w.got(clip(school, 60), shareAmount(total), formatEthDay(day, lang, false)), `${parts.join("; ")}.`, w.no(lines.map((l) => l.receiptNo).join(", ")), remaining > 0 ? w.left(shareAmount(remaining)) : null, w.close].filter(Boolean).join(" ");
}
