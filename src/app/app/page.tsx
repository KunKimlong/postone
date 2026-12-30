import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { HomeScreen } from "@/components/app/home-screen";
import { requireCreator } from "@/core/access/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("nav"))("home")} · PostOne` };
}

export default async function HomePage() {
  const { name } = await requireCreator();
  return <HomeScreen name={name} />;
}
