import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalArticle } from "@/components/site/legal-article";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("site"))("terms")} · PostOne` };
}

export default function TermsPage() {
  return <LegalArticle page="terms" />;
}
