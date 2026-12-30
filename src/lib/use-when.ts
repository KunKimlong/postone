"use client";

import { useLocale } from "next-intl";
import { toLanguage } from "@/i18n/language";
import { writeDay, writeTime } from "./time";

/** Dates in the creator's language, always in Phnom Penh time and with the digits 0 to 9. */
export function useWhen() {
  const language = toLanguage(useLocale());
  return {
    time: (iso: string) => writeTime(new Date(iso), language),
    day: (iso: string) => writeDay(new Date(iso), language),
  };
}
