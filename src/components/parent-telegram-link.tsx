"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { makeParentLink } from "@/actions/parent-telegram";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { SendText } from "@/components/galmee/send-text";
import { PrintButton } from "@/components/print-button";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { parentInvite } from "@/lib/parent-telegram";

/** Makes the link of one parent and shows it three ways: a code to scan at the window, a slip to take home, a text to send. */
export function ParentTelegramLink({ guardianId, parent, phone, school, lang }: { guardianId: string; parent: string; phone: string | null; school: string; lang: Locale }) {
  const t = useTranslations("parentTelegram");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<"tooMany" | "notReady" | "failed" | null>(null);
  const [pending, start] = useTransition();

  function make() {
    setError(null);
    start(async () => {
      try {
        const r = await makeParentLink(guardianId);
        if (r.ok) setUrl(r.url);
        else setError(r.code);
      } catch {
        setError("failed");
      }
    });
  }

  return (
    <div className="grid gap-4">
      {error ? <p role="alert" className="text-sm text-destructive print:hidden">{t(`errors.${error}`)}</p> : null}
      {url ? (
        <>
          <div lang={lang} className="receipt-paper receipt-58 grid w-[58mm] max-w-full justify-items-center gap-2 border bg-white p-3 text-center text-[0.8125rem] text-black">
            <p className="text-base font-bold break-words">{school}</p>
            <p className="font-semibold break-words">{t("slipTitle")}</p>
            <ReceiptQr value={url} size={176} label={t("codeLabel", { name: parent })} />
            <p>{t("slipHow")}</p>
            <p className="break-words">{t("slipFor", { name: parent })}</p>
          </div>
          <PrintButton label={t("print")} />
          <SendText phone={phone} lang={lang} text={parentInvite(lang, school, url)} />
        </>
      ) : null}
      <Button type="button" size="lg" variant={url ? "outline" : "default"} disabled={pending} aria-busy={pending} onClick={make} className="justify-self-start print:hidden">
        <Send aria-hidden />
        {t(url ? "again" : "make")}
      </Button>
    </div>
  );
}
