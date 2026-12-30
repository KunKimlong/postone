// Khmer first. The choice is kept in the cookie "language", and in the creator's account after log in.

export const LANGUAGES = ["km", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = "km";
export const LANGUAGE_COOKIE = "language";
export const LANGUAGE_NAMES: Record<Language, string> = { km: "ខ្មែរ", en: "English" };

export function toLanguage(value: string | undefined | null): Language {
  return LANGUAGES.find((l) => l === value) ?? DEFAULT_LANGUAGE;
}
