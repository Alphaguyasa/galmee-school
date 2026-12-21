/**
 * The family statement as a short message a school can send from the phone's share menu: what each child still
 * owes this school year and the total, in am/om/en. Nothing is sent by the app.
 */
import { shareAmount } from "@/lib/galmee/balance-share";

type Child = { fullName: string; classLabel: string; bills: { remaining: number }[] };

const WORDS = {
  am: { owes: "ያልተከፈለ ክፍያ", total: "ጠቅላላ", none: "ምንም ያልተከፈለ ክፍያ የለም።", birr: (a: string) => `${a} ብር`, thanks: "እናመሰግናለን።" },
  om: { owes: "Kaffaltii hin kaffalamne", total: "Waliigala", none: "Kaffaltiin hin kaffalamne hin jiru.", birr: (a: string) => `birrii ${a}`, thanks: "Galatoomaa." },
  en: { owes: "Fees still to pay", total: "Total", none: "Nothing is owed.", birr: (a: string) => `${a} birr`, thanks: "Thank you." },
} as const;

export function familyShareText(input: { lang: string; school: string; guardian: string | null; children: Child[] }): string {
  const w = WORDS[(input.lang in WORDS ? input.lang : "en") as keyof typeof WORDS];
  const head = input.guardian ? `${input.school.trim()} → ${input.guardian.trim()}` : input.school.trim();
  const owing = input.children
    .map((c) => ({ c, due: Math.round(c.bills.reduce((s, b) => s + b.remaining, 0) * 100) / 100 }))
    .filter((x) => x.due > 0);
  if (owing.length === 0) return [head, w.none, w.thanks].join("\n");
  const total = owing.reduce((s, x) => s + x.due, 0);
  return [head, `${w.owes}:`, ...owing.map((x) => `• ${x.c.fullName} (${x.c.classLabel}): ${w.birr(shareAmount(x.due))}`), `${w.total}: ${w.birr(shareAmount(total))}`, "", w.thanks].join("\n");
}
