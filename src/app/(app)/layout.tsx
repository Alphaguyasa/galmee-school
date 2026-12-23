import { getLocale, getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { BillingFrame } from "@/components/billing/billing-frame";
import { BillingBanner } from "@/components/galmee/billing-banner";
import { PageKeeper } from "@/components/galmee/page-keeper";
import { getSession } from "@/server/dal/session";

/** Screens needed without a network, kept on the phone even before they are opened. */
const KEEP = ["/", "/attendance", "/fees"];
/** Here the ?class= is another class: each is kept on its own. */
const OWN_ADDRESS = ["/attendance", "/marks", "/timetable"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ userId, profile, tenant }, tRoles, locale] = await Promise.all([getSession(), getTranslations("roles"), getLocale()]);
  const canPay = profile.role === "owner" || profile.role === "manager";
  return (
    <BillingFrame tenantId={tenant.id}>
      <AppShell
        tenantName={tenant.name}
        logoUrl={tenant.logoUrl}
        userName={profile.fullName}
        roleLabel={tRoles(profile.role)}
        role={profile.role}
        notice={<BillingBanner lang={locale} howToPayHref={canPay ? "/subscription#pay" : undefined} />}
      >
        <PageKeeper userId={userId} always={KEEP} withQuery={OWN_ADDRESS} />
        {children}
      </AppShell>
    </BillingFrame>
  );
}
