import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalArticle } from "@/components/site/legal-article";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("site"))("dataDeletion")} · PostOne` };
}

export default function DataDeletionPage() {
  return <LegalArticle page="deletion" />;
}
