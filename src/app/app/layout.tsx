import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { PhoneMenu, SideMenu, TopBar } from "@/components/app/app-nav";
import { isTestMode } from "@/connectors";
import { accessEndsAt, hasAccess } from "@/core/access/access";
import { requireCreator } from "@/core/access/session";
import { toLanguage } from "@/i18n/language";
import { writeDay } from "@/lib/time";

export const metadata: Metadata = { robots: { index: false } };

const notice = "border-border border-b px-4 py-2 text-[13px] leading-relaxed font-semibold sm:px-6 lg:px-9";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { name, workspace } = await requireCreator();
  const t = await getTranslations("notice");
  const tSettings = await getTranslations("settings");
  const tCommon = await getTranslations("common");
  const end = accessEndsAt(workspace);
  const date = end && writeDay(end, toLanguage(await getLocale()));
  const paid = workspace.paidUntil !== null && workspace.paidUntil > new Date();
  const active = date !== null && hasAccess(workspace);
  return (
    <div className="md:bg-card flex flex-1 flex-col md:flex-row">
      <a
        href="#content"
        className="bg-card focus:ring-ring sr-only z-30 rounded-lg px-4 py-3 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-3"
      >
        {tCommon("skip")}
      </a>
      <SideMenu access={active ? tSettings(paid ? "accessPaid" : "accessTrial", { date }) : null} />
      <PhoneMenu />
      <div className="flex min-w-0 flex-1 flex-col md:pr-5 md:pb-5 lg:pr-8 lg:pb-8">
        <TopBar name={name} />
        {/* Room at the bottom for the menu of the phone. */}
        <div className="bg-background flex-1 pb-28 md:overflow-clip md:rounded-4xl md:pb-4">
          {isTestMode() && <p className={cn(notice, "bg-action-bg text-action")}>{t("testMode")}</p>}
          {date && !hasAccess(workspace) && (
            <p className={cn(notice, "bg-failed-bg text-failed")}>{t("ended", { date })}</p>
          )}
          {active && !paid && (
            // On a computer the menu says it.
            <p className={cn(notice, "bg-card text-muted-foreground md:hidden")}>{t("trial", { date })}</p>
          )}
          <main id="content" tabIndex={-1} className="px-4 py-6 outline-none sm:px-6 md:scroll-mt-24 md:py-9 lg:px-9">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
