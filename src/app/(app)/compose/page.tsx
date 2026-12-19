import type { Metadata } from "next";
import { Composer } from "@/components/composer";
import { business } from "@/lib/sample-data";

export const metadata: Metadata = { title: "New post · PostOne" };

export default function ComposePage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <p className="text-muted-foreground text-[15px] font-medium">{business.name}</p>
        <h1 className="text-3xl font-bold tracking-tight">New post</h1>
      </header>
      <Composer />
    </div>
  );
}
