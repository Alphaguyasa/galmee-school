import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { locales, type Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { honours, missingMarks, PLACES } from "@/lib/honours";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { cn } from "@/lib/utils";
import { listClassTermMarks, listClassTermRanks, listSubjects } from "@/server/dal/marks";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";
import { marksQuerySchema } from "@/server/validation";

const LANGUAGE: Record<Locale, string> = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" };

/** Certificates of honour for the best of a class in a term, one on a sheet (owner and managers). */
export default async function CertificatesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const query = marksQuerySchema.parse(sp);
  const [{ profile, tenant }, classes, screen] = await Promise.all([getSession(), listClasses(), getLocale() as Promise<Locale>]);
  if (profile.role === "staff") redirect("/marks");
  const selected = classes.find((c) => c.id === query.class);
  if (!selected) notFound();
  const term = query.term ?? 1;
  const places = PLACES.find((p) => String(p) === sp.places) ?? 3;
  const lang = locales.find((l) => l === sp.lang) ?? screen;
  const year = currentSchoolYear();
  const classLabel = `${selected.grade} ${selected.section}`;
  const [t, tm, c, register, ranks, subjects] = await Promise.all([
    getTranslations("certificates"),
    getTranslations("marks"),
    getTranslations({ locale: lang, namespace: "certificates" }),
    listRegister({ year, classId: selected.id }),
    listClassTermRanks(selected.id, year, term),
    listSubjects(selected.grade),
  ]);
  const ids = register.map((r) => r.enrollmentId);
  const missing = missingMarks(subjects.map((s) => s.id), ids, await listClassTermMarks(term, ids));
  const best = honours(register, ranks, places);
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const href = (p: { term?: number; places?: number; lang?: string }) => `/marks/certificates?class=${selected.id}&term=${p.term ?? term}&places=${p.places ?? places}&lang=${p.lang ?? lang}`;
  const chips = (label: string, items: { key: string; href: string; text: string; on: boolean; lang?: string }[]) => (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 print:hidden">
      <span className="w-full text-sm font-medium">{label}</span>
      {items.map((i) => (
        <Link key={i.key} href={i.href} replace prefetch={false} aria-current={i.on ? "page" : undefined} className={cn(buttonVariants({ variant: i.on ? "default" : "outline" }), "min-h-12")}>
          <span lang={i.lang}>{i.text}</span>
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-4 print:block print:max-w-none">
      <Link href={`/marks?class=${selected.id}&term=${term}`} className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold print:hidden">
        {t("title")} · {classLabel}
      </h1>
      {chips(tm("term"), [1, 2, 3, 4].map((n) => ({ key: String(n), href: href({ term: n }), text: tm("termN", { n }), on: n === term })))}
      {chips(t("howFar"), PLACES.map((p) => ({ key: String(p), href: href({ places: p }), text: t("upTo", { n: p }), on: p === places })))}
      {chips(t("language"), locales.map((l) => ({ key: l, href: href({ lang: l }), text: LANGUAGE[l], on: l === lang, lang: l })))}
      {best.length > 0 && missing > 0 ? (
        <p role="status" className="flex items-start gap-2 rounded-md border border-warn p-3 text-sm font-semibold print:hidden">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          {t("notFinal", { count: missing })}
        </p>
      ) : null}
      {best.length === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("none")}</p>
      ) : (
        <>
          <PrintButton label={t("print", { count: best.length })} />
          <div lang={lang} className="grid gap-4 print:block">
            {best.map((h) => (
              <article key={h.enrollmentId} aria-label={h.fullName} className="honour-sheet grid content-between gap-6 rounded-lg border-4 border-double border-black bg-white p-5 text-center text-black md:p-10">
                <header className="grid justify-items-center gap-2">
                  {tenant.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- school logos come from Supabase Storage
                    <img src={tenant.logoUrl} alt="" className="size-16 rounded-md object-cover" />
                  ) : null}
                  <p className="text-lg font-bold break-words">{tenant.name}</p>
                  <h2 className="text-2xl font-bold md:text-4xl print:text-4xl">{c("heading")}</h2>
                </header>
                <div className="grid gap-3">
                  <p className="print:text-lg">{c("given")}</p>
                  <p className="text-2xl font-bold break-words md:text-3xl print:text-4xl">{h.fullName}</p>
                  <p className="num text-balance print:text-xl">{c("body", { rank: h.rank, size: h.classSize, class: classLabel, term, year, average: num.format(h.average) })}</p>
                </div>
                <footer className="grid grid-cols-2 gap-8 pt-8 text-sm sm:grid-cols-3 print:grid-cols-3">
                  <p className="border-t border-black pt-1">{c("teacher")}</p>
                  <p className="num order-last col-span-2 sm:order-none sm:col-span-1 print:order-none print:col-span-1">{formatEthiopianDate(addisToday(), lang)}</p>
                  <p className="border-t border-black pt-1">{c("director")}</p>
                </footer>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
