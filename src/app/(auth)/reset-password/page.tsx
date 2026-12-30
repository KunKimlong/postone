import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PASSWORD_MIN } from "@/server/auth";
import { ResetForm } from "./reset-form";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: `${(await getTranslations("auth.reset"))("title")} · PostOne`,
    referrer: "no-referrer", // the address holds the token
    robots: { index: false },
  };
}

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token : ""} passwordMin={PASSWORD_MIN} />;
}
