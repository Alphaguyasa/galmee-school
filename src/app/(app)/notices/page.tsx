import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { NoticeMaker } from "@/components/notice-maker";
import { addisToday, currentSchoolYear } from "@/lib/school-year";
import { getSession } from "@/server/dal/session";
import { listClasses, listParentContacts } from "@/server/dal/students";

/** A note to all parents: chosen, dated, printed several on a page or shared from the phone. Nothing is saved or sent by itself. */
export default async function NoticesPage() {
  const [{ tenant, userId }, t, classes, contacts] = await Promise.all([
    getSession(),
    getTranslations("notices"),
    // The note can be made and shared without them.
    listClasses().catch(() => []),
    listParentContacts(currentSchoolYear()).catch(() => []),
  ]);
  return (
    <div className="grid max-w-xl grid-cols-1 gap-4 print:block print:max-w-none">
      <Link href="/students" className="flex h-12 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1 print:hidden">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <NoticeMaker
        school={tenant.name}
        today={addisToday()}
        classes={classes.map((c) => ({ id: c.id, label: `${c.grade} ${c.section}` }))}
        parents={contacts.map((p) => ({ key: p.guardianId, name: p.name, phone: p.phone, children: p.children.join(", "), classIds: p.classIds }))}
        scope={`school:${tenant.id}:${userId}`}
      />
    </div>
  );
}
