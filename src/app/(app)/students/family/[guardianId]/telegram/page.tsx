import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CircleCheck, CircleDashed } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import { ParentTelegramLink } from "@/components/parent-telegram-link";
import type { Locale } from "@/i18n/config";
import { parentTelegramIsOn } from "@/lib/parent-telegram";
import { getParentTelegram } from "@/server/dal/parent-telegram";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** A parent gets the school's messages on Telegram: handed out at the window, as a code or a slip. */
export default async function ParentTelegramPage({ params }: { params: Promise<{ guardianId: string }> }) {
  const { guardianId } = await params;
  if (!parentTelegramIsOn() || !uuidParam.safeParse(guardianId).success) notFound();
  const [parent, { tenant }, t, locale] = await Promise.all([getParentTelegram(guardianId), getSession(), getTranslations("parentTelegram"), getLocale() as Promise<Locale>]);
  if (!parent) notFound();
  return (
    <div className="grid max-w-md gap-4">
      <Link href={`/students/family/${guardianId}`} className="flex min-h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1 print:hidden">
        <h1 className="text-xl font-bold">{t("title")}</h1>
        <p className="font-semibold break-words">{parent.name}</p>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <div className="print:hidden">
        <StatusBadge tone={parent.connected ? "ok" : "neutral"} icon={parent.connected ? CircleCheck : CircleDashed}>
          {t(parent.connected ? "connected" : "notConnected")}
        </StatusBadge>
      </div>
      {parent.connected ? <p className="text-sm print:hidden">{t("replaceHint")}</p> : null}
      <ParentTelegramLink guardianId={guardianId} parent={parent.name} phone={parent.phone} school={tenant.name} lang={locale} />
    </div>
  );
}
