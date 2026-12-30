import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SettingsScreen } from "@/components/app/settings-screen";
import { accessEndsAt, hasAccess } from "@/core/access/access";
import { requireCreator } from "@/core/access/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("nav"))("settings")} · PostOne` };
}

export default async function SettingsPage() {
  const { name, email, language, role, workspace } = await requireCreator();
  return (
    <SettingsScreen
      me={{
        name,
        email,
        language,
        isAdmin: role === "admin",
        accessEndsAt: accessEndsAt(workspace)?.toISOString() ?? null,
        hasAccess: hasAccess(workspace),
        paid: workspace.paidUntil !== null && workspace.paidUntil > new Date(),
      }}
    />
  );
}
