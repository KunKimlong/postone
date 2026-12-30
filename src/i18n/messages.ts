import authEn from "@/messages/auth.en.json";
import authKm from "@/messages/auth.km.json";
import en from "@/messages/en.json";
import km from "@/messages/km.json";

/** Every word on the screens. The log in screens keep theirs in auth.*.json. */
export const MESSAGES = {
  en: { ...en, ...authEn },
  km: { ...km, ...authKm },
};
