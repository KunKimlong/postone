import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { TIME_ZONE } from "@/lib/time";
import { LANGUAGE_COOKIE, toLanguage } from "./language";
import { MESSAGES } from "./messages";

export default getRequestConfig(async () => {
  const locale = toLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
  return { locale, messages: MESSAGES[locale], timeZone: TIME_ZONE };
});
