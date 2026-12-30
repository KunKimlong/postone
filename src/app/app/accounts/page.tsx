import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountsScreen } from "@/components/app/accounts-screen";
import { requireCreator } from "@/core/access/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("nav"))("accounts")} · PostOne` };
}

export default async function AccountsPage({ searchParams }: PageProps<"/app/accounts">) {
  await requireCreator();
  const { connected, problem } = await searchParams;
  return (
    <AccountsScreen
      justConnected={connected !== undefined}
      connectProblem={typeof problem === "string" ? problem : undefined}
    />
  );
}
