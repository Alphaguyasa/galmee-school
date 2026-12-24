import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { Button } from "@/components/ui/button";
import { readRooms, seatPlan } from "@/lib/exam-seats";
import { currentSchoolYear } from "@/lib/school-year";
import { getSession } from "@/server/dal/session";
import { listClasses, listRegister } from "@/server/dal/students";

/** Exam seats: the classes that write are mixed over the rooms; a page for each door, to print (owner and managers). */
export default async function ExamSeatsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, { profile, tenant }, classes, t] = await Promise.all([searchParams, getSession(), listClasses(), getTranslations("examSeats")]);
  if (profile.role === "staff") redirect("/marks");
  const wanted = new Set([sp.class ?? []].flat());
  const chosen = classes.filter((c) => wanted.has(c.id));
  const typed = typeof sp.rooms === "string" ? sp.rooms.slice(0, 4000) : "";
  const about = typeof sp.about === "string" ? sp.about.trim().slice(0, 120) : "";
  const { rooms, bad } = readRooms(typed);
  const year = currentSchoolYear();
  const registers = rooms.length > 0 ? await Promise.all(chosen.map((c) => listRegister({ year, classId: c.id }))) : [];
  const plan = seatPlan(rooms, registers.map((rows, i) => rows.map((r) => ({ id: r.enrollmentId, name: r.fullName, rollNo: r.rollNo, classId: chosen[i].id }))));
  const className = new Map(classes.map((c) => [c.id, `${c.grade} ${c.section}`]));
  const seated = plan.rooms.reduce((n, r) => n + r.sitters.length, 0);
  const cell = "border border-foreground/60 px-2 py-1";

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <div className="grid gap-1 print:hidden">
        <Link href="/marks" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {classes.length === 0 ? (
        <p className="border-l-2 border-margin py-3 pl-4 text-muted-foreground">{t("noClasses")}</p>
      ) : (
        <form className="grid gap-4 print:hidden">
          <label className="grid gap-1.5 text-sm font-medium">
            {t("about")}
            <input name="about" defaultValue={about} maxLength={120} placeholder={t("aboutHint")} autoComplete="off" className="h-12 rounded-md border border-input bg-card px-3 text-base" />
          </label>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">{t("who")}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {classes.map((c) => (
                <label key={c.id} className="flex min-h-12 items-center gap-3 rounded-md border bg-card px-3 has-[:checked]:border-primary has-[:checked]:bg-accent">
                  <input type="checkbox" name="class" value={c.id} defaultChecked={wanted.has(c.id)} className="size-5 shrink-0 accent-primary" />
                  {c.grade} {c.section}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("rooms")}
            <textarea name="rooms" defaultValue={typed} rows={5} required aria-describedby="rooms-hint" placeholder={t("roomsExample")} className="rounded-md border border-input bg-card px-3 py-2 text-base" />
            <span id="rooms-hint" className="font-normal text-muted-foreground">{t("roomsHint")}</span>
          </label>
          <Button type="submit" size="lg" className="justify-self-start">
            {t("make")}
          </Button>
        </form>
      )}
      {typed && (bad.length > 0 || chosen.length === 0 || plan.left.length > 0 || plan.sameNextTo > 0) ? (
        <ul role="status" className="grid gap-1 rounded-md border border-warn p-3 text-sm print:hidden">
          {[
            chosen.length === 0 ? t("chooseClass") : null,
            bad.length > 0 ? t("badRooms", { lines: bad.slice(0, 5).join("; ") }) : null,
            plan.left.length > 0 ? t("noSeat", { count: plan.left.length }) : null,
            plan.sameNextTo > 0 ? t("sameNext", { count: plan.sameNextTo }) : null,
          ].flatMap((m) =>
            m ? [
              <li key={m} className="flex items-start gap-2 font-semibold">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                <span className="min-w-0 break-words">{m}</span>
              </li>,
            ] : [],
          )}
        </ul>
      ) : null}
      {seated > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 print:hidden">
            <PrintButton label={t("print")} />
            <p className="num text-sm">{t("seated", { count: seated, rooms: plan.rooms.filter((r) => r.sitters.length > 0).length })}</p>
          </div>
          {plan.rooms
            .filter((r) => r.sitters.length > 0)
            .map((r, i) => (
              <section key={`${i}.${r.name}`} aria-label={r.name} className="galmee-report-paper break-after-page rounded-lg border bg-card p-3 last:break-after-auto print:border-0 print:p-0">
                <header className="flex flex-wrap items-baseline justify-between gap-x-6 pb-2">
                  <h2 className="text-xl font-bold break-words">{r.name}</h2>
                  <p className="text-sm">
                    {tenant.name}
                    {about ? ` · ${about}` : ""}
                  </p>
                  <p className="num w-full text-sm">
                    {t("ofSeats", { taken: r.sitters.length, seats: r.seats })} ·{" "}
                    {[...new Set(r.sitters.map((s) => s.classId))]
                      .map((id) => `${className.get(id)}: ${r.sitters.filter((s) => s.classId === id).length}`)
                      .join(" · ")}
                  </p>
                </header>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className={`${cell} w-12`}>{t("seat")}</th>
                      <th scope="col" className={`${cell} text-left`}>{t("name")}</th>
                      <th scope="col" className={cell}>{t("class")}</th>
                      <th scope="col" className={`${cell} hidden w-32 print:table-cell`}>{t("signature")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.sitters.map((s) => (
                      <tr key={s.id} className="break-inside-avoid">
                        <td className={`${cell} num text-center font-bold`}>{s.seat}</td>
                        <th scope="row" className={`${cell} text-left font-medium [overflow-wrap:anywhere]`}>{s.name}</th>
                        <td className={`${cell} num text-center whitespace-nowrap`}>
                          {className.get(s.classId)}
                          {s.rollNo === null ? "" : ` · ${s.rollNo}`}
                        </td>
                        <td className={`${cell} hidden print:table-cell`} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
        </>
      ) : null}
    </div>
  );
}
