import { writeDay, writeTime } from "@/lib/time";
import type { Reason } from "@/lib/reasons";
import { PLATFORM_NAMES, type Platform } from "@/platforms";

// The words of every email. Never a caption, title, photo or video: Resend keeps the text for 30 days
// (Email, section 4). A native speaker reads the Khmer before customers do.

export type EmailValues = {
  invitation: { link: string };
  reset: { link: string };
  failures: { items: { platform: Platform; at: Date; reason: Reason }[]; link: string };
  trial_ending: { endsAt: Date };
  access_ended: Record<string, never>;
  account_deleted: Record<string, never>;
};
export type EmailKind = keyof EmailValues;
export type Language = "km" | "en";
export type EmailText = { subject: string; lines: string[]; button?: { label: string; link: string } };

const REASON_TEXT: Record<Reason, { en: string; km: string }> = {
  reconnect: { en: "Connect this account again.", km: "សូមភ្ជាប់គណនីនេះម្ដងទៀត។" },
  checkpoint: {
    en: "The platform wants you to check this account in its own app.",
    km: "សូមបើកកម្មវិធីនោះ ហើយពិនិត្យគណនីរបស់អ្នក។",
  },
  not_connected: { en: "This account is not connected.", km: "គណនីនេះមិនបានភ្ជាប់ទេ។" },
  daily_limit: {
    en: "This account reached its daily limit. Post it later.",
    km: "គណនីនេះបង្ហោះគ្រប់ចំនួនសម្រាប់ថ្ងៃនេះហើយ។ សូមបង្ហោះពេលក្រោយ។",
  },
  too_late: {
    en: "The time passed more than 1 hour ago, so we did not post it. Do you still want to?",
    km: "ហួសម៉ោងជាង ១ ម៉ោងហើយ ដូច្នេះយើងមិនបានបង្ហោះទេ។ តើអ្នកនៅចង់បង្ហោះទេ?",
  },
  access_ended: { en: "Your trial or paid time is over.", km: "រយៈពេលប្រើប្រាស់របស់អ្នកបានចប់ហើយ។" },
  maybe_posted: {
    en: "It may have been posted. Look in the app before you post it again.",
    km: "វាអាចបានបង្ហោះរួចហើយ។ សូមមើលក្នុងកម្មវិធីសិន មុនបង្ហោះម្ដងទៀត។",
  },
  no_clear_answer: {
    en: "We got no clear answer. Look in the app before you post it again.",
    km: "យើងមិនបានទទួលចម្លើយច្បាស់ទេ។ សូមមើលក្នុងកម្មវិធីសិន មុនបង្ហោះម្ដងទៀត។",
  },
  in_tiktok_app: {
    en: "It is waiting in your TikTok app. Open TikTok to finish it.",
    km: "វានៅរង់ចាំក្នុងកម្មវិធី TikTok របស់អ្នក។ សូមបើក TikTok ដើម្បីបង្ហោះ។",
  },
  tiktok_not_approved: {
    en: "TikTok hasn't approved PostOne yet. Set your TikTok account to private, then post it again.",
    km: "TikTok មិនទាន់បានអនុម័ត PostOne ទេ។ សូមកំណត់គណនី TikTok របស់អ្នកជាឯកជន រួចបង្ហោះម្ដងទៀត។",
  },
  tiktok_app_limit: {
    en: "Too many people posted to TikTok through PostOne today. Post it tomorrow.",
    km: "ថ្ងៃនេះមានមនុស្សច្រើនពេកបានបង្ហោះទៅ TikTok តាម PostOne។ សូមបង្ហោះថ្ងៃស្អែក។",
  },
  youtube_app_limit: {
    en: "Too many videos went to YouTube through PostOne today. Post it tomorrow.",
    km: "ថ្ងៃនេះមានវីដេអូច្រើនពេកបានបង្ហោះទៅ YouTube តាម PostOne។ សូមបង្ហោះថ្ងៃស្អែក។",
  },
  choices: {
    en: "Your choices no longer fit this account. Choose again.",
    km: "ជម្រើសរបស់អ្នកមិនត្រូវនឹងគណនីនេះទៀតទេ។ សូមជ្រើសម្ដងទៀត។",
  },
  platform_down: { en: "The platform did not answer.", km: "កម្មវិធីនោះមិនឆ្លើយតបទេ។" },
  file_problem: {
    en: "The platform can't use this video or photo.",
    km: "កម្មវិធីនោះមិនអាចប្រើវីដេអូ ឬរូបភាពនេះបានទេ។",
  },
  content_rejected: { en: "The platform refused this post.", km: "កម្មវិធីនោះមិនទទួលយកការបង្ហោះនេះទេ។" },
  tiktok_privacy: {
    en: "This TikTok account doesn't allow who you chose to see it. Choose again.",
    km: "គណនី TikTok នេះមិនអនុញ្ញាតជម្រើសអ្នកមើលនេះទេ។ សូមជ្រើសម្ដងទៀត។",
  },
  our_problem: {
    en: "The problem is on our side. We are looking at it.",
    km: "បញ្ហានេះមកពីខាងយើង។ យើងកំពុងដោះស្រាយ។",
  },
  file_deleted: {
    en: "The file is already deleted. Make a new post.",
    km: "ឯកសារត្រូវបានលុបហើយ។ សូមបង្កើតការបង្ហោះថ្មី។",
  },
  expired: { en: "It waited for you for 30 days.", km: "វាបានរង់ចាំអ្នក ៣០ ថ្ងៃហើយ។" },
  unknown: { en: "Something went wrong.", km: "មានបញ្ហាអ្វីមួយ។" },
};

const MAX_ITEMS = 10;

function failures({ items, link }: EmailValues["failures"], language: Language): EmailText {
  const km = language === "km";
  const list = items
    .slice(0, MAX_ITEMS)
    .map((i) => `• ${PLATFORM_NAMES[i.platform]}, ${writeTime(i.at, language)}: ${REASON_TEXT[i.reason][language]}`);
  const more = items.length - list.length;
  if (more > 0) list.push(km ? `• និង ${more} ទៀត` : `• and ${more} more`);
  return {
    subject: km
      ? `ការបង្ហោះ ${items.length} ត្រូវការអ្នកពិនិត្យ`
      : items.length === 1
        ? "One post needs you"
        : `${items.length} posts need you`,
    lines: [km ? "ការបង្ហោះទាំងនេះមិនទាន់បានជោគជ័យទេ៖" : "These did not work yet:", ...list],
    button: { label: km ? "មើលក្នុង PostOne" : "Open PostOne", link },
  };
}

const WRITERS: { [K in EmailKind]: (values: EmailValues[K], language: Language) => EmailText } = {
  invitation: ({ link }, language) =>
    language === "km"
      ? {
          subject: "ការអញ្ជើញឱ្យសាកល្បង PostOne",
          lines: [
            "អ្នកត្រូវបានអញ្ជើញឱ្យសាកល្បង PostOne។ បង្ហោះតែម្ដង ទៅ TikTok, YouTube និង Facebook Page របស់អ្នក។",
            "តំណនេះប្រើបានតែម្ដង ហើយសម្រាប់តែអ្នកប៉ុណ្ណោះ។ សូមកុំផ្ញើបន្តទៅអ្នកផ្សេង។",
          ],
          button: { label: "បង្កើតគណនី", link },
        }
      : {
          subject: "Your invitation to PostOne",
          lines: [
            "You are invited to try PostOne: post once to your TikTok, YouTube and Facebook Page.",
            "This link works once and is only for you. Please don't share it.",
          ],
          button: { label: "Create your account", link },
        },
  reset: ({ link }, language) =>
    language === "km"
      ? {
          subject: "ប្ដូរពាក្យសម្ងាត់ PostOne",
          lines: [
            "ចុចប៊ូតុងខាងក្រោម ដើម្បីជ្រើសពាក្យសម្ងាត់ថ្មី។ តំណនេះប្រើបានតែម្ដង ក្នុងរយៈពេល ១ ម៉ោង។",
            "បើអ្នកមិនបានស្នើសុំទេ សូមកុំធ្វើអ្វីទាំងអស់។ ពាក្យសម្ងាត់របស់អ្នកមិនផ្លាស់ប្ដូរទេ។",
          ],
          button: { label: "ជ្រើសពាក្យសម្ងាត់ថ្មី", link },
        }
      : {
          subject: "Reset your PostOne password",
          lines: [
            "Tap the button to choose a new password. The link works once, for 1 hour.",
            "If you didn't ask for this, do nothing. Your password stays the same.",
          ],
          button: { label: "Choose a new password", link },
        },
  failures,
  trial_ending: ({ endsAt }, language) =>
    language === "km"
      ? {
          subject: "ការសាកល្បង PostOne របស់អ្នកជិតចប់ហើយ",
          lines: [
            `ការសាកល្បងរបស់អ្នកចប់នៅថ្ងៃទី ${writeDay(endsAt, language)}។`,
            "បន្ទាប់ពីនោះ ការបង្ហោះដែលបានកំណត់ម៉ោងនឹងឈប់។ បើអ្នកចង់បន្តប្រើ សូមឆ្លើយតបមក Long។",
          ],
        }
      : {
          subject: "Your PostOne trial ends soon",
          lines: [
            `Your trial ends on ${writeDay(endsAt, language)}.`,
            "After that, scheduled posts stop. If you want to continue, contact Long.",
          ],
        },
  access_ended: (_values, language) =>
    language === "km"
      ? {
          subject: "រយៈពេលប្រើប្រាស់ PostOne របស់អ្នកបានចប់",
          lines: [
            "ការបង្ហោះដែលបានកំណត់ម៉ោងត្រូវបានបញ្ឈប់។ ការបង្ហោះដែលបានចេញរួចហើយ នៅដដែល។",
            "បន្តិចទៀត គណនីសង្គមរបស់អ្នកនឹងត្រូវបានផ្ដាច់។ បើអ្នកចង់បន្តប្រើ សូមទាក់ទង Long។",
          ],
        }
      : {
          subject: "Your PostOne time is over",
          lines: [
            "Your scheduled posts are stopped. Posts that are already published stay where they are.",
            "Your social accounts will be disconnected soon. If you want to continue, contact Long.",
          ],
        },
  account_deleted: (_values, language) =>
    language === "km"
      ? {
          subject: "គណនី PostOne របស់អ្នកត្រូវបានលុប",
          lines: [
            "គណនី ឯកសារ និងការភ្ជាប់របស់អ្នកត្រូវបានលុបហើយ។ ការបង្ហោះដែលបានចេញរួចហើយ នៅលើកម្មវិធីទាំងនោះដដែល។",
            "យើងរក្សាទុកតែកំណត់ត្រាបង់ប្រាក់ ដែលច្បាប់តម្រូវប៉ុណ្ណោះ។",
          ],
        }
      : {
          subject: "Your PostOne account is deleted",
          lines: [
            "Your account, files and connections are deleted. Posts that are already published stay on those platforms.",
            "We keep only payment records that the law requires.",
          ],
        },
};

export function writeEmail<K extends EmailKind>(kind: K, language: Language, values: EmailValues[K]): EmailText {
  return WRITERS[kind](values, language);
}
