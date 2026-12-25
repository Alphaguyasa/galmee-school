import { getTranslations } from "next-intl/server";
import { AppNav } from "@/components/app-nav";
import { OfflineBanner } from "@/components/galmee/offline-banner";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { OfflineSync } from "@/components/offline-sync";
import { LogoutButton } from "@/components/logout-button";
import { ThemeSetting } from "@/components/galmee/theme-setting";

type ShellProps = {
  tenantName: string;
  logoUrl: string | null;
  userName: string;
  roleLabel: string;
  role: string;
  /** A note under the header on every screen, such as a payment that is due. */
  notice?: React.ReactNode;
  children: React.ReactNode;
};

function TenantBadge({
  tenantName,
  logoUrl,
  inverse = false,
}: Pick<ShellProps, "tenantName" | "logoUrl"> & { inverse?: boolean }) {
  return (
    <div className="flex min-w-0 flex-[1_1_3.5rem] items-center gap-2 md:flex-initial">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- tenant logos come from Supabase Storage
        <img src={logoUrl} alt="" className="size-8 rounded-lg object-cover" />
      ) : (
        <Logo inverse={inverse} />
      )}
      <span className="truncate font-bold md:line-clamp-2 md:whitespace-normal">{tenantName}</span>
    </div>
  );
}

export async function AppShell({ tenantName, logoUrl, userName, roleLabel, role, notice, children }: ShellProps) {
  const tCommon = await getTranslations("common");
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[17rem_1fr] print:block">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-3 focus:text-foreground"
      >
        {tCommon("skipToContent")}
      </a>
      <aside className="hidden border-r bg-card md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:self-start md:overflow-y-auto md:gap-6 md:p-4 print:hidden">
        <TenantBadge tenantName={tenantName} logoUrl={logoUrl} />
        <OfflineSync role={role} />
        <AppNav variant="side" />
        <div className="mt-auto grid grid-cols-1 gap-3">
          <div className="text-sm">
            <div className="truncate font-medium">{userName}</div>
            <div className="text-muted-foreground">{roleLabel}</div>
          </div>
          <LanguageSwitcher />
          <ThemeSetting />
          <LogoutButton variant="side" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-2 bg-primary px-4 py-2 text-primary-foreground md:hidden print:hidden">
          <TenantBadge tenantName={tenantName} logoUrl={logoUrl} inverse />
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            <OfflineSync role={role} />
            <LanguageSwitcher inverse />
            <LogoutButton variant="header" />
          </div>
        </header>
        <OfflineBanner label={tCommon("offline")} />
        <div className="print:hidden">{notice}</div>
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 md:p-8">{children}</main>
      </div>

      <div className="md:hidden print:hidden">
        <AppNav variant="bottom" />
      </div>
    </div>
  );
}
