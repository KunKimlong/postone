"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LANGUAGE_COOKIE, LANGUAGE_NAMES, LANGUAGES } from "@/i18n/language";
import { cn } from "cn";

/** onChosen saves the choice somewhere more than in this browser. */
export function LanguageSwitch({ onChosen }: { onChosen?: (language: (typeof LANGUAGES)[number]) => void }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  return (
    <div role="group" aria-label={t("language")} className="border-border bg-card inline-flex rounded-lg border p-0.5">
      {LANGUAGES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          onClick={() => {
            document.cookie = `${LANGUAGE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
            onChosen?.(l);
            router.refresh();
          }}
          className={cn(
            "focus-visible:ring-ring min-h-11 min-w-12 rounded-md px-3 text-sm font-semibold outline-none focus-visible:ring-2",
            locale === l ? "bg-foreground text-card" : "text-muted-foreground",
          )}
        >
          {LANGUAGE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}
