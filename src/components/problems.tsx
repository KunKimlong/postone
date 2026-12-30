"use client";

import { Circle, CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import type { Problem } from "@/platforms";

export function useProblemText() {
  const t = useTranslations("problems");
  return (p: Problem) => (t.has(p.key) ? t(p.key, p.values) : t("serverError"));
}

/** Something that just went wrong. A screen reader says it at once. */
export function ProblemAlert({ problem }: { problem: Problem | null }) {
  const text = useProblemText();
  if (!problem) return null;
  return (
    <p
      role="alert"
      className="bg-failed-bg text-failed flex gap-2.5 rounded-lg px-4 py-3 text-[15px] leading-relaxed font-semibold"
    >
      <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      {text(problem)}
    </p>
  );
}

// Not a mistake: the creator only hasn't come to it yet. So it isn't red.
const NOT_YET = new Set([
  "textEmpty",
  "tiktokPrivacyMissing",
  "youtubeTitleMissing",
  "youtubePrivacyMissing",
  "youtubePaidMissing",
  "youtubeKidsMissing",
]);

/** What still has to change before posting. */
export function ProblemList({ problems }: { problems: Problem[] }) {
  const text = useProblemText();
  if (!problems.length) return null;
  return (
    <ul className="flex flex-col gap-1.5 text-sm leading-relaxed font-semibold">
      {problems.map((p, i) => {
        const later = NOT_YET.has(p.key);
        const Icon = later ? Circle : CircleAlert;
        return (
          <li key={`${p.key}-${i}`} className={cn("flex gap-2", later ? "text-muted-foreground" : "text-failed")}>
            <Icon className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
            {text(p)}
          </li>
        );
      })}
    </ul>
  );
}
