import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCreator } from "@/core/access/session";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("auth.login"))("title")} · PostOne` };
}

/** Only our own two areas. Anything else could send someone to another website after log in. */
const safeNext = (next: string | string[] | undefined) =>
  typeof next === "string" && /^\/(app|admin)(\/[\w/-]*)?$/.test(next) ? next : "/app";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);
  if (await getCreator()) redirect(next);
  return <LoginForm next={next} />;
}
