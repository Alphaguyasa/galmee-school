"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { EthDateFields } from "@/components/galmee/period-picker";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { PrintButton } from "@/components/print-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { isoToEth, shiftDay } from "@/lib/galmee/eth-calendar";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { NEEDS, NOTICE_KINDS, NOTICE_LANGS, noticeMessage, noticeProblem, noticeText, type NoticeKind } from "@/lib/school-notice";
import { cn } from "@/lib/utils";

/** Notes on one A4 page, to cut apart. */
const PER_PAGE = [1, 2, 4, 8] as const;
const LANG_NAMES = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" } as const;
const chip = (on: boolean) =>
  cn("flex min-h-12 cursor-pointer items-center justify-center rounded-md border px-3 text-center text-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card");

export type NoticeParent = { key: string; name: string; phone: string; children: string; classIds: string[] };

/** The same words are the same message; a changed note shows as not sent. */
const fingerprint = (text: string) => {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)!) | 0;
  return (h >>> 0).toString(36);
};

export function NoticeMaker({ school, today, classes = [], parents = [], scope = "" }: { school: string; today: string; classes?: { id: string; label: string }[]; parents?: NoticeParent[]; scope?: string }) {
  const t = useTranslations("notices");
  const locale = useLocale() as Locale;
  const [kind, setKind] = useState<NoticeKind>("meeting");
  const [from, setFrom] = useState(() => shiftDay(today, 1));
  const [to, setTo] = useState(() => shiftDay(today, 1));
  const [time, setTime] = useState("09:00");
  const [own, setOwn] = useState("");
  const [langs, setLangs] = useState<readonly (typeof NOTICE_LANGS)[number][]>(["am", "om"]);
  const [classId, setClassId] = useState("");
  const [perPage, setPerPage] = useState<(typeof PER_PAGE)[number]>(4);

  const notice = { kind, from, to, time, own };
  const needs = NEEDS[kind];
  const problem = noticeProblem(notice);
  const past = needs.day && from < today;
  const chosen = NOTICE_LANGS.filter((l) => langs.includes(l));
  const message = problem ? "" : noticeMessage(school, notice, kind === "own" ? [] : chosen);
  const group = parents.filter((p) => p.classIds.includes(classId));
  // The date fields offer the coming year too.
  const lastDay = shiftDay(today, 366);

  const card = (
    <>
      <p className="font-bold break-words">{school}</p>
      {chosen.map((l) => {
        const text = noticeText(notice, l);
        return text ? (
          <p key={l} lang={l} className="break-words">
            {text}
          </p>
        ) : null;
      })}
      {own.trim() ? <p className="break-words whitespace-pre-line">{own.trim()}</p> : null}
    </>
  );

  return (
    <div className="grid gap-5 print:block">
      <div className="grid gap-5 print:hidden">
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t("kind")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {NOTICE_KINDS.map((k) => (
              <label key={k} className={chip(k === kind)}>
                <input type="radio" name="kind" checked={k === kind} onChange={() => setKind(k)} className="sr-only" />
                {t(`kinds.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>
        {needs.day ? (
          <EthDateFields
            legend={t(needs.to ? "from" : "day")}
            lang={locale}
            today={lastDay}
            value={isoToEth(from)}
            onChange={(e) => {
              const next = fieldsToDay(e);
              setFrom(next);
              if (to < next) setTo(next);
            }}
          />
        ) : null}
        {needs.to ? <EthDateFields legend={t("to")} lang={locale} today={lastDay} value={isoToEth(to)} onChange={(e) => setTo(fieldsToDay(e))} /> : null}
        {needs.time ? (
          <div className="grid gap-2">
            <Label htmlFor="time">{t("time")}</Label>
            <Input id="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-describedby="time-hint" className="num h-12 w-40" />
            <p id="time-hint" className="text-sm text-muted-foreground">
              {t("timeHint")}
            </p>
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor="own">{t(kind === "own" ? "ownText" : "ownLine")}</Label>
          <textarea
            id="own"
            value={own}
            onChange={(e) => setOwn(e.target.value)}
            maxLength={500}
            rows={3}
            className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>
        {kind !== "own" ? (
          <fieldset className="grid gap-2">
            <legend className="mb-2 font-semibold">{t("languages")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {NOTICE_LANGS.map((l) => {
                const on = langs.includes(l);
                return (
                  <label key={l} className={chip(on)}>
                    <input
                      type="checkbox"
                      checked={on}
                      // One language always stays: a note without words cannot go out.
                      disabled={on && langs.length === 1}
                      onChange={() => setLangs((prev) => (on ? prev.filter((x) => x !== l) : [...prev, l]))}
                      className="sr-only"
                    />
                    <span lang={l}>{LANG_NAMES[l]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}
      </div>
      <div aria-live="polite" className="text-sm font-semibold empty:hidden print:hidden">
        {problem ? <p className="text-destructive">{t(`problems.${problem}`)}</p> : past ? <p className="text-warn">{t("past")}</p> : null}
      </div>
      {problem ? null : (
        <>
          <section aria-labelledby="preview" className="grid gap-2 print:hidden">
            <h2 id="preview" className="font-semibold">
              {t("preview")}
            </h2>
            <div className="grid gap-2 rounded-lg border bg-card p-4">{card}</div>
            <ShareTextButton lang={locale} label={t("share")} text={message} />
          </section>
          {parents.length > 0 ? (
            <section aria-labelledby="send" className="grid gap-3 border-t pt-4 print:hidden">
              <div className="grid gap-1">
                <h2 id="send" className="font-semibold">
                  {t("sendTitle")}
                </h2>
                <p className="text-sm text-muted-foreground">{t("sendHint")}</p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="send-class">{t("sendClass")}</Label>
                <select id="send-class" value={classId} onChange={(e) => setClassId(e.target.value)} className="h-12 rounded-md border border-input bg-card px-3 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                  <option value="">{t("sendPick")}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              {classId ? (
                <PhoneMessages
                  groups={[
                    {
                      title: t("sendGroup", { class: classes.find((c) => c.id === classId)?.label ?? "", count: group.length }),
                      rows: group.map((p) => ({ key: `note:${p.key}:${fingerprint(message)}`, name: p.name, detail: p.children, phone: p.phone, text: message })),
                    },
                  ]}
                  scope={scope}
                  today={today}
                  lang={locale}
                />
              ) : null}
            </section>
          ) : null}
          <fieldset className="grid gap-2 print:hidden">
            <legend className="mb-2 font-semibold">{t("perPage")}</legend>
            <div className="grid grid-cols-4 gap-2">
              {PER_PAGE.map((n) => (
                <label key={n} className={chip(n === perPage)}>
                  <input type="radio" name="perPage" checked={n === perPage} onChange={() => setPerPage(n)} className="sr-only" />
                  <span className="num">{n}</span>
                </label>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{t("perPageHint")}</p>
          </fieldset>
          <PrintButton label={t("print")} />
          <div aria-hidden className={cn("hidden print:grid", perPage > 1 && "grid-cols-2", perPage === 2 && "grid-cols-1", perPage === 1 ? "text-xl" : perPage === 8 ? "text-xs" : "text-base")}>
            {Array.from({ length: perPage }, (_, i) => (
              <div key={i} className={cn("grid content-start gap-2 break-inside-avoid border border-dashed border-foreground/60 p-4", perPage === 1 && "border-0", perPage === 8 && "gap-1 p-3")}>
                {card}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
