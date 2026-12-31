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

/**
 * An app wants to read this creator's posts and sent them here to log in first (MCP). After that they go back to the
 * same question. Better Auth checks every value again, so a changed address does nothing.
 */
function backToApp(params: Record<string, string | string[] | undefined>): string | null {
  if (!params.sig || !params.client_id) return null;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    // Its own marks for this page, and "ask to log in", which is done now.
    if (key === "sig" || key === "exp" || key.startsWith("ba_") || key === "prompt") continue;
    for (const v of [value ?? []].flat()) query.append(key, v);
  }
  return `/api/auth/oauth2/authorize?${query}`;
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = backToApp(params) ?? safeNext(params.next);
  if (await getCreator()) redirect(next);
  return <LoginForm next={next} />;
}
