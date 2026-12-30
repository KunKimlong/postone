"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LANGUAGE_NAMES, LANGUAGES, type Language } from "@/i18n/language";
import { rememberLanguage } from "./post";

export function LanguageChoice() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  return (
    <select
      aria-label={t("language")}
      value={locale}
      onChange={(e) => {
        rememberLanguage(e.target.value as Language);
        router.refresh();
      }}
      className="border-input bg-card h-11 rounded-lg border px-3 text-[15px]"
    >
      {LANGUAGES.map((l) => (
        <option key={l} value={l} lang={l}>
          {LANGUAGE_NAMES[l]}
        </option>
      ))}
    </select>
  );
}
