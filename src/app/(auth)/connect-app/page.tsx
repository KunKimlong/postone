import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { askingApp } from "@/core/apps/apps";
import { getCreator } from "@/core/access/session";
import { AuthCard, textLink } from "../_components/form";
import { AllowForm } from "./allow-form";

// "Let this app read your posts?" Better Auth sends the creator here after the log in (server/auth.ts).

export async function generateMetadata(): Promise<Metadata> {
  return { title: "PostOne", description: (await getTranslations("auth.app"))("title"), robots: { index: false } };
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export default async function ConnectAppPage({ searchParams }: PageProps<"/connect-app">) {
  const params = await searchParams;
  const creator = await getCreator();
  // The log in ended meanwhile: log in, then the same question again.
  if (!creator) redirect(`/login?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, one(v)]))}`);
  const app = params.sig ? await askingApp(one(params.client_id), one(params.redirect_uri)) : null;
  if (!app) {
    const t = await getTranslations("auth.app");
    return (
      <AuthCard title={t("badTitle")} text={t("badText")}>
        <Link href="/app" className={`${textLink} w-fit`}>
          {t("home")}
        </Link>
      </AuthCard>
    );
  }
  return <AllowForm app={app} email={creator.email} />;
}
