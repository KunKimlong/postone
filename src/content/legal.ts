import "server-only";

import type { Language } from "@/i18n/language";
import { legalEn } from "./legal.en";
import { legalKm } from "./legal.km";
import type { LegalPages } from "./legal-types";
import type { Operator } from "./operator";

export const LEGAL: Record<Language, (o: Operator) => LegalPages> = { en: legalEn, km: legalKm };
