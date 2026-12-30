import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Composer } from "@/components/compose/composer";
import { requireCreator } from "@/core/access/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getTranslations("nav"))("newPost")} · PostOne` };
}

/** The start screen opens it with ?kind=video, photo or text. */
export default async function NewPostPage({ searchParams }: PageProps<"/app/posts/new">) {
  await requireCreator();
  const { kind } = await searchParams;
  return <Composer key={String(kind)} firstKind={kind === "photo" || kind === "text" ? kind : "video"} />;
}
