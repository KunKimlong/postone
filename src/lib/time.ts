// Saved in UTC, shown in Phnom Penh time, which is always UTC+7 (no summer time).

export const TIME_ZONE = "Asia/Phnom_Penh";
const OFFSET_MS = 7 * 3_600_000;

/** For <input type="datetime-local">: "2026-12-28T19:00" in Phnom Penh time, wherever the phone is. */
export function toLocalInput(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+07:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const after = (from: Date, ms: number) => new Date(from.getTime() + ms);

// Written here and not by the browser: many browsers have no Khmer dates and show English ones, and then the
// server and the browser would write different words.
const MONTHS = {
  km: ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"],
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
};
type Language = keyof typeof MONTHS;

/** "28 December 2026" in Phnom Penh. */
export function writeDay(date: Date, language: Language): string {
  const d = new Date(date.getTime() + OFFSET_MS);
  return `${d.getUTCDate()} ${MONTHS[language][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "28 Dec, 19:05" in Phnom Penh. Khmer month names are short already. */
export function writeTime(date: Date, language: Language): string {
  const d = new Date(date.getTime() + OFFSET_MS);
  const month = MONTHS[language][d.getUTCMonth()];
  return `${d.getUTCDate()} ${language === "en" ? month.slice(0, 3) : month}, ${d.toISOString().slice(11, 16)}`;
}
