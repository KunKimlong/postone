"use client";

import { useTranslations } from "next-intl";
import { BigButton } from "@/components/actions";
import { ProblemAlert } from "@/components/problems";
import type { Problem } from "@/platforms";

export function LoadingText({ text }: { text?: string }) {
  const t = useTranslations("common");
  return (
    <p role="status" className="text-muted-foreground py-2 text-[15px]">
      {text ?? t("loading")}
    </p>
  );
}

/** Grey lines where the content will be, so the page doesn't jump. A screen reader hears "Loading". */
export function LoadingRows({ rows = 3 }: { rows?: number }) {
  const t = useTranslations("common");
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="bg-foreground/6 h-12 animate-pulse rounded-lg motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export function LoadFailed({ problem, onRetry }: { problem: Problem; onRetry: () => void }) {
  const t = useTranslations("common");
  return (
    <div className="flex flex-col items-start gap-3">
      <ProblemAlert problem={problem} />
      <BigButton variant="outline" onClick={onRetry}>
        {t("tryAgain")}
      </BigButton>
    </div>
  );
}
