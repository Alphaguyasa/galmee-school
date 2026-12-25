import type { EthLang } from "@/lib/galmee/eth-calendar";

/** Off until the bot that knows parents is running: PARENT_TELEGRAM=on in the hosting settings. An older bot would answer a parent with the wrong words. */
export const parentTelegramIsOn = () => process.env.PARENT_TELEGRAM === "on";

/** Our own links only: what comes back is printed as a code that parents open. */
export function isBotLink(url: unknown): url is string {
  return typeof url === "string" && /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Za-z0-9_-]{8,64}$/.test(url);
}

const INVITE: Record<EthLang, (school: string, url: string) => string> = {
  am: (s, url) => `${s}፦ የትምህርት ቤቱን መልእክቶች በቴሌግራም ለመቀበል ይህን ይክፈቱና START ይጫኑ፦ ${url} ሊንኩ ለ3 ቀን ያገለግላል፤ ለሌላ ሰው አይላኩት።`,
  om: (s, url) => `${s}: ergaa mana barumsaa Telegram irratti argachuuf kana banaatii START tuqaa: ${url} Liinkiin kun guyyaa 3f hojjeta; nama biraaf hin erginaa.`,
  en: (s, url) => `${s}: to get the school's messages on Telegram, open this and press START: ${url} The link works for 3 days; please do not pass it on.`,
};

/** The invitation as a text message from the school's own phone. */
export function parentInvite(lang: EthLang, school: string, url: string): string {
  return INVITE[lang](school.trim().slice(0, 60), url);
}
