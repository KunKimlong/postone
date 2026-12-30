import { getTranslations } from "next-intl/server";
import { BigLink } from "@/components/actions";
import { PageTitle } from "@/components/section";

export default async function NotFound() {
  const t = await getTranslations("pages");
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-5 py-16">
      <PageTitle>{t("notFoundTitle")}</PageTitle>
      <p className="leading-relaxed">{t("notFound")}</p>
      <BigLink href="/">{t("home")}</BigLink>
    </main>
  );
}
