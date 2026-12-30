import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PostsScreen } from "@/components/posts/posts-screen";
import { requireCreator } from "@/core/access/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("nav"))("posts")} · PostOne` };
}

export default async function PostsPage({ searchParams }: PageProps<"/app/posts">) {
  await requireCreator();
  const { saved, q } = await searchParams;
  const words = typeof q === "string" ? q.trim().slice(0, 100) : "";
  // The key: other words start with an empty list.
  return <PostsScreen key={words} words={words} saved={saved === "now" || saved === "later" ? saved : null} />;
}
