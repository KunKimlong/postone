import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { checkInvitation } from "@/core/access/invitations";
import { PASSWORD_MIN } from "@/server/auth";
import { AuthCard, textLink } from "../_components/form";
import { JoinForm } from "./join-form";

export async function generateMetadata(): Promise<Metadata> {
  // The address holds the code, so it isn't sent to other websites or kept by search engines.
  return {
    title: `${(await getTranslations("auth.join"))("title")} · PostOne`,
    referrer: "no-referrer",
    robots: { index: false },
  };
}

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const { code } = await searchParams;
  const invitation = typeof code === "string" && code.length <= 100 ? await checkInvitation(code) : null;
  if (invitation) return <JoinForm code={code as string} email={invitation.email} passwordMin={PASSWORD_MIN} />;

  const t = await getTranslations("auth.join");
  return (
    <AuthCard title={t("badTitle")} text={t("badText")}>
      <Link href="/login" className={`${textLink} w-fit`}>
        {t("logIn")}
      </Link>
    </AuthCard>
  );
}
