/** Short notes from the school to all parents, in the three languages, to print and send home or to share from the phone. */
import { formatEthDay, shiftDay, weekdayIndex, type EthLang } from "@/lib/galmee/eth-calendar";

export const NOTICE_KINDS = ["meeting", "closed", "exam", "fees", "early", "own"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export const NOTICE_LANGS = ["am", "om", "en"] as const;

/** What a kind asks for besides the free line. */
export const NEEDS: Record<NoticeKind, { to: boolean; time: boolean; day: boolean }> = {
  meeting: { day: true, to: false, time: true },
  closed: { day: true, to: true, time: false },
  exam: { day: true, to: true, time: false },
  fees: { day: true, to: false, time: false },
  early: { day: true, to: false, time: true },
  own: { day: false, to: false, time: false },
};

export type Notice = { kind: NoticeKind; /** ISO days. */ from: string; to: string; /** 'HH:MM', 24 hours. */ time: string; own: string };

// Monday first, like weekdayIndex.
const WEEKDAYS: Record<EthLang, readonly string[]> = {
  am: ["ሰኞ", "ማክሰኞ", "ረቡዕ", "ሐሙስ", "ዓርብ", "ቅዳሜ", "እሑድ"],
  om: ["Wiixata", "Kibxata", "Roobii", "Kamisa", "Jimaata", "Sanbata", "Dilbata"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};

/** Without the era: parents live in this calendar, and "E.C.." at the end of a sentence reads like a mistake. */
export const noticeDay = (iso: string, lang: EthLang) => `${WEEKDAYS[lang][weekdayIndex(iso)]}${lang === "am" ? "" : ","} ${formatEthDay(iso, lang, false)}`;

/**
 * The time as parents say it. The Ethiopian day starts at six in the morning: 09:00 is three o'clock in the morning
 * hours. English readers get both, because either reading alone would send somebody six hours wrong.
 */
export function noticeTime(time: string, lang: EthLang): string {
  const [h, m] = time.split(":").map(Number);
  const local = `${(h + 6) % 12 || 12}:${String(m).padStart(2, "0")}`;
  const part = h < 6 ? 3 : h < 12 ? 0 : h < 18 ? 1 : 2;
  if (lang === "am") return `${["ከጠዋቱ", "ከቀኑ", "ከምሽቱ", "ከሌሊቱ"][part]} ${local} ሰዓት`;
  if (lang === "om") return `sa'aatii ${local} (${["ganama", "waaree booda", "galgala", "halkan"][part]})`;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} (${local} Ethiopian time)`;
}

/** The next day with lessons after `iso`: Saturday and Sunday are skipped. */
export function nextSchoolDay(iso: string): string {
  let d = shiftDay(iso, 1);
  while (weekdayIndex(d) > 4) d = shiftDay(d, 1);
  return d;
}

export type NoticeProblem = "day" | "order" | "time" | "text";

/** What is still missing or wrong, or null when the note can go out. */
export function noticeProblem(n: Notice): NoticeProblem | null {
  const needs = NEEDS[n.kind];
  if (n.kind === "own" && n.own.trim().length < 3) return "text";
  if (needs.day && !n.from) return "day";
  if (needs.to && n.to < n.from) return "order";
  if (needs.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(n.time)) return "time";
  return null;
}

/** The sentences of the note in one language, without the school's name and the free line. Empty for a note of one's own. */
export function noticeText(n: Notice, lang: EthLang): string {
  if (n.kind === "own" || noticeProblem(n)) return "";
  const from = noticeDay(n.from, lang);
  const to = noticeDay(NEEDS[n.kind].to ? n.to : n.from, lang);
  const one = !NEEDS[n.kind].to || n.from === n.to;
  const time = NEEDS[n.kind].time ? noticeTime(n.time, lang) : "";
  const back = noticeDay(nextSchoolDay(NEEDS[n.kind].to ? n.to : n.from), lang);
  const texts: Record<EthLang, Record<Exclude<NoticeKind, "own">, string>> = {
    am: {
      meeting: `የወላጆች ስብሰባ ${from} ${time} ይካሄዳል። እባክዎ ይገኙ።`,
      closed: one ? `${from} ትምህርት ቤቱ ዝግ ነው። ትምህርት የሚቀጥለው ${back} ነው።` : `ከ${from} እስከ ${to} ትምህርት ቤቱ ዝግ ነው። ትምህርት የሚቀጥለው ${back} ነው።`,
      exam: one ? `ፈተና ${from} ይሰጣል። እባክዎ ልጅዎ በሰዓቱ እንዲመጣ ያድርጉ።` : `ፈተና ከ${from} እስከ ${to} ይሰጣል። እባክዎ ልጅዎ በየቀኑ በሰዓቱ እንዲመጣ ያድርጉ።`,
      fees: `እባክዎ የትምህርት ቤት ክፍያ እስከ ${from} ድረስ ይክፈሉ። አስቀድመው ለከፈሉ እናመሰግናለን።`,
      early: `${from} ትምህርት ${time} ያበቃል። እባክዎ ልጅዎን በዚያ ሰዓት ይውሰዱ።`,
    },
    om: {
      meeting: `Walgahiin maatii ${from}, ${time} ni gaggeeffama. Maaloo argamaa.`,
      closed: one ? `${from} manni barumsaa cufaadha. Barnoonni ${back} itti fufa.` : `${from} irraa hanga ${to} manni barumsaa cufaadha. Barnoonni ${back} itti fufa.`,
      exam: one ? `Qormaanni ${from} ni kennama. Maaloo mucaan keessan yeroon akka dhufu taasisaa.` : `Qormaanni ${from} irraa hanga ${to} ni kennama. Maaloo mucaan keessan guyyaa hunda yeroon akka dhufu taasisaa.`,
      fees: `Maaloo kaffaltii mana barumsaa hanga ${from} kaffalaa. Warra duraan kaffaltan galatoomaa.`,
      early: `${from} barnoonni ${time} irratti xumurama. Maaloo mucaa keessan yeroo sanatti fudhadhaa.`,
    },
    en: {
      meeting: `Parents' meeting on ${from} at ${time}. Please come.`,
      closed: one ? `The school is closed on ${from}. Lessons go on again on ${back}.` : `The school is closed from ${from} to ${to}. Lessons go on again on ${back}.`,
      exam: one ? `There is an exam on ${from}. Please see that your child comes on time.` : `Exams are from ${from} to ${to}. Please see that your child comes on time every day.`,
      fees: `Please pay the school fees by ${from}. Thank you if you have already paid.`,
      early: `On ${from} lessons end at ${time}. Please collect your child then.`,
    },
  };
  return texts[lang][n.kind];
}

/** The whole note as one message: the school, each chosen language, then the office's own line. */
export function noticeMessage(school: string, n: Notice, langs: readonly EthLang[]): string {
  return [school, ...langs.map((l) => noticeText(n, l)), n.own.trim()].filter(Boolean).join("\n\n");
}
