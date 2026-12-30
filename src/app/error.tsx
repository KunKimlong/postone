"use client";

import { useTranslations } from "next-intl";
import { BigButton } from "@/components/actions";
import { PageTitle } from "@/components/section";

export default function ErrorPage() {
  const t = useTranslations("pages");
  const tCommon = useTranslations("common");
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-5 py-16">
      <PageTitle>{t("errorTitle")}</PageTitle>
      <p className="leading-relaxed">{t("error")}</p>
      <BigButton onClick={() => window.location.reload()}>{tCommon("tryAgain")}</BigButton>
    </main>
  );
}
