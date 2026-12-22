import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { LetterNote } from "@/components/letter-note";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { locales, type Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { addisToday } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { getLeavingLetter } from "@/server/dal/letter";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const LANGUAGE: Record<Locale, string> = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" };

/** The letter a school writes for a student who moves to another school. Owner and manager; the letter has its own language. */
export default async function LeavingLetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp, session, screen] = await Promise.all([params, searchParams, getSession(), getLocale() as Promise<Locale>]);
  if (!uuidParam.safeParse(id).success) notFound();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") redirect(`/students/${id}`);
  const lang = locales.find((l) => l === sp.lang) ?? screen;
  const [letter, t, l] = await Promise.all([getLeavingLetter(id), getTranslations("letter"), getTranslations({ locale: lang, namespace: "letter" })]);
  if (!letter) notFound();
  const [latest] = letter.years;
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <Link href={`/students/${id}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {letter.fullName}
      </Link>
      <h1 className="text-2xl font-semibold print:hidden">{t("title")}</h1>
      <nav aria-label={t("language")} className="flex flex-wrap gap-2 print:hidden">
        {locales.map((x) => (
          <Link
            key={x}
            href={`/students/${id}/letter?lang=${x}`}
            aria-current={x === lang ? "page" : undefined}
            className={cn(buttonVariants({ variant: x === lang ? "default" : "outline" }), "min-h-12")}
          >
            <span lang={x}>{LANGUAGE[x]}</span>
          </Link>
        ))}
      </nav>
      {letter.owed > 0 ? <p className="rounded-md border border-warn p-3 print:hidden">{t("owedWarning")}</p> : null}

      <article lang={lang} className="grid gap-5 rounded-lg border bg-card p-4 md:p-8 print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4 border-b pb-3">
          <div className="flex min-w-0 items-center gap-3">
            {session.tenant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- school logos come from Supabase Storage
              <img src={session.tenant.logoUrl} alt="" className="size-14 rounded-md object-cover" />
            ) : null}
            <p className="text-xl font-bold break-words">{session.tenant.name}</p>
          </div>
          <dl className="grid shrink-0 gap-1 text-sm">
            <div className="flex gap-1">
              <dt>{l("date")}</dt>
              <dd className="font-semibold">{formatEthiopianDate(addisToday(), lang)}</dd>
            </div>
            <div className="flex items-end gap-1">
              <dt>{l("number")}</dt>
              <dd className="min-w-24 flex-1 border-b border-foreground">
                <span className="sr-only">{l("blank")}</span>
              </dd>
            </div>
          </dl>
        </header>
        <h2 className="text-center text-lg font-bold">{l("heading")}</h2>
        <p>{l("body", { name: letter.fullName, school: session.tenant.name, class: latest.classLabel, year: latest.year })}</p>
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 print:grid-cols-2">
          <Fact label={l("student")} value={letter.fullName} />
          {letter.gender ? <Fact label={l("gender")} value={l(letter.gender.toLowerCase() === "f" ? "female" : "male")} /> : null}
          {letter.studentNo ? <Fact label={l("studentNo")} value={letter.studentNo} /> : null}
          {letter.guardianName ? <Fact label={l("guardian")} value={letter.guardianName} /> : null}
          {letter.marked > 0 ? <Fact label={l("attendance", { year: latest.year })} value={l("attendanceValue", { present: letter.present, marked: letter.marked })} /> : null}
          <Fact label={l("fees")} value={letter.owed > 0 ? l("feesOwed", { amount: formatBirr(letter.owed, lang) }) : l("feesClear")} />
        </dl>
        <table className="w-full border-t text-left">
          <thead>
            <tr className="border-b">
              <th scope="col" className="py-2 font-semibold">{l("year")}</th>
              <th scope="col" className="py-2 font-semibold">{l("class")}</th>
              <th scope="col" className="py-2 text-right font-semibold">{l("average")}</th>
            </tr>
          </thead>
          <tbody className="num">
            {letter.years.map((y) => (
              <tr key={y.year} className="border-b">
                <td className="py-2">{y.year}</td>
                <td className="py-2">{y.classLabel}</td>
                <td className="py-2 text-right">{y.average === null ? "–" : l("averageValue", { average: num.format(y.average), terms: y.terms })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <LetterNote label={t("note")} hint={t("noteHint")} />
        <div className="grid grid-cols-2 gap-8 pt-12">
          <p className="border-t border-foreground pt-1 text-sm">{l("director")}</p>
          <p className="border-t border-foreground pt-1 text-sm">{l("stamp")}</p>
        </div>
      </article>
      <PrintButton label={t("print")} />
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold break-words">{value}</dd>
    </div>
  );
}
