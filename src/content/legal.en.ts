import type { LegalPages } from "./legal-types";
import type { Operator } from "./operator";

// DRAFT. A Cambodian lawyer must read these pages before anyone pays, and every sentence must stay true for the
// product that is really built. When the product changes, change this text too. Keep legal.km.ts the same.

export const legalEn = (o: Operator): LegalPages => ({
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        title: "Who we are",
        blocks: [{ p: `PostOne is operated by ${o.name}, ${o.address}, Cambodia. Contact: ${o.email}.` }],
      },
      {
        title: "What PostOne does",
        blocks: [{ p: "PostOne publishes your content to the social media accounts that you connect." }],
      },
      {
        title: "What we collect",
        blocks: [
          {
            table: {
              head: ["Data", "Why"],
              rows: [
                ["Name, email, language and password (saved as a hash, so we can't read it)", "Your account"],
                ["Photos, videos, captions, titles, choices and times", "To publish the posts you ask for"],
                [
                  "Names and IDs of the Pages, accounts and channels you connect",
                  "To show them to you and post to the right one",
                ],
                [
                  "The permissions that the platforms give us, and the token of your Telegram bot (all encrypted)",
                  "To post for you",
                ],
                ["Post results: status, link and error", "To show you what happened"],
                ["Payment records: name, amount, date and KHQR reference", "To know until when you have paid"],
                ["Technical data: IP address, browser and time of log in", "Security and fixing problems"],
              ],
            },
          },
        ],
      },
      {
        title: "What we never do",
        blocks: [
          {
            list: [
              "We never ask for your social media passwords.",
              "We never sell your data.",
              "We never post anything you did not ask us to post.",
              "We don't look at your posts, unless you ask us for help or the law requires it. Our admin page shows only whether a post worked, not what is in it.",
              "We don't use your content or your social media data to train AI.",
            ],
          },
        ],
      },
      {
        title: "Who processes data for us",
        blocks: [
          {
            table: {
              head: ["Company", "What it does", "Where"],
              rows: [
                [
                  "Cloudflare (R2)",
                  "Stores your photos and videos for a short time, and our encrypted backups",
                  o.filesRegion,
                ],
                [
                  "Cloudflare (Turnstile)",
                  "Checks on the log in pages that you are a person and not a robot. It gets your IP address and technical data about your browser",
                  "Outside Cambodia",
                ],
                [o.hosting, "Runs PostOne and its database", o.hostingRegion],
                [
                  "Resend",
                  "Sends our emails to you. They never contain your captions, photos or videos",
                  "United States",
                ],
                [
                  "Telegram",
                  "Tells us when a post fails: your name, the platform, the time and the reason. Never your captions, photos or videos",
                  "Outside Cambodia",
                ],
              ],
            },
          },
          {
            p: "So your data is also processed outside Cambodia. When you publish, your content goes to the platform you chose, and that platform's own privacy policy applies:",
          },
          {
            links: [
              { label: "Facebook (Meta)", href: "https://www.facebook.com/privacy/policy/" },
              { label: "TikTok", href: "https://www.tiktok.com/legal/privacy-policy" },
              { label: "YouTube (Google)", href: "https://policies.google.com/privacy" },
              { label: "Telegram", href: "https://telegram.org/privacy" },
            ],
          },
        ],
      },
      {
        title: "AI apps that you connect",
        blocks: [
          {
            p: "You can let an AI app of another company read your PostOne account. This is off until you tap Allow. The app can then read your posts (text, titles, times, links and results), the names of your connected accounts, and counts of your posts. It can't post, change or delete anything, and it doesn't get your email address, files or passwords.",
          },
          {
            p: "What the app reads goes to that company, also outside Cambodia, and its own privacy policy applies. You can remove the app at any time under Settings. PostOne then stops at once, but can't delete what the app already read.",
          },
        ],
      },
      {
        title: "YouTube",
        blocks: [
          {
            p: "If you connect YouTube, PostOne uses YouTube API Services. By using this you also agree to the YouTube Terms of Service. You can remove the access at any time in your Google security settings.",
          },
          {
            p: "PostOne's use of information received from Google APIs follows the Google API Services User Data Policy, including the Limited Use requirements.",
          },
          {
            links: [
              { label: "YouTube Terms of Service", href: "https://www.youtube.com/t/terms" },
              { label: "Google security settings", href: "https://security.google.com/settings/security/permissions" },
              {
                label: "Google API Services User Data Policy",
                href: "https://developers.google.com/terms/api-services-user-data-policy",
              },
            ],
          },
        ],
      },
      {
        title: "How long we keep it",
        blocks: [
          {
            table: {
              head: ["Data", "Time"],
              rows: [
                ["Photos and videos", "Until every account you chose has finished, then 7 days more"],
                ["Post history", "While your account is open"],
                [
                  "Connection to a social account",
                  "Until you disconnect it, delete your account, or your time on PostOne ends",
                ],
                [
                  "Account data after you delete your account",
                  "Deleted within 30 days, also from our backups. Payment records stay as long as Cambodian law requires",
                ],
              ],
            },
          },
        ],
      },
      {
        title: "Cookies",
        blocks: [
          {
            p: "PostOne uses only the cookies it needs: one keeps you logged in, and one remembers your language. We have no advertising or tracking cookies.",
          },
        ],
      },
      {
        title: "Your choices",
        blocks: [
          {
            p: `You can disconnect an account under Accounts, and delete everything under Settings. To see, correct or get a copy of your data, email ${o.email}. We answer within 14 days.`,
          },
        ],
      },
      {
        title: "Security",
        blocks: [
          {
            p: "We use encrypted connections, and keep our access keys on our server. No system is perfectly safe. If a data leak affects you, we will tell you as soon as we can.",
          },
        ],
      },
      { title: "Children", blocks: [{ p: "PostOne is for people aged 18 or over." }] },
      { title: "Changes", blocks: [{ p: "We will tell you by email before an important change." }] },
    ],
  },

  terms: {
    title: "Terms of Service",
    sections: [
      {
        title: "Agreement",
        blocks: [{ p: `By using PostOne you agree to these Terms. PostOne is operated by ${o.name}.` }],
      },
      {
        title: "Your account",
        blocks: [
          {
            p: "PostOne is by invitation. You must be 18 or over, give correct information and keep your password safe. You are responsible for what is posted from your account.",
          },
        ],
      },
      {
        title: "Your content",
        blocks: [
          {
            p: "You own your content. You allow us, and the companies that help us, to store and send it only so that we can publish it for you.",
          },
        ],
      },
      {
        title: "Your responsibility",
        blocks: [
          {
            p: "You confirm that you have the right to use the photos, videos, music and text you publish, and that you may manage the accounts you connect.",
          },
        ],
      },
      {
        title: "Not allowed",
        blocks: [
          { p: "You may not use PostOne for:" },
          {
            list: [
              "illegal content, scams or false information",
              "spam, or the same post repeated many times",
              "content that belongs to someone else",
              "buying or selling likes, views or followers",
              "political advertising",
              "trying to break or copy the service",
            ],
          },
        ],
      },
      {
        title: "Other platforms",
        blocks: [
          {
            p: "Facebook, TikTok, YouTube and Telegram have their own rules, and you must follow them. They can limit, remove or delay posts, and can change how PostOne works. By connecting YouTube you agree to the YouTube Terms of Service.",
          },
          { links: [{ label: "YouTube Terms of Service", href: "https://www.youtube.com/t/terms" }] },
        ],
      },
      {
        title: "How we connect",
        blocks: [
          {
            p: "PostOne connects straight to TikTok, YouTube and Facebook with its own app. You log in on the platform's own page, and PostOne never sees your password. For Telegram, you make your own bot and give PostOne its token. PostOne keeps these permissions and tokens encrypted until you disconnect. If we change how we connect, we may ask you to connect again.",
          },
        ],
      },
      {
        title: "Free trial",
        blocks: [
          {
            p: "You see the last day of your trial in Settings. If you don't continue after it, scheduled posts stop, and your social accounts are disconnected from PostOne.",
          },
        ],
      },
      {
        title: "Payment",
        blocks: [
          {
            p: "The trial is free. If you want to continue after it, we tell you the price first. You pay in advance by KHQR. Nothing is charged automatically.",
          },
        ],
      },
      {
        title: "Stopping",
        blocks: [{ p: "You can stop at any time. PostOne then works until the end of the time you paid for." }],
      },
      {
        title: "Service",
        blocks: [
          {
            p: "We work hard to publish on time, but we can't promise that the service never stops or that every post succeeds. A post that is more than one hour late isn't sent by itself: we ask you first. Please check important posts.",
          },
        ],
      },
      {
        title: "Closing an account",
        blocks: [
          { p: "We may pause or close an account that breaks these Terms. Where possible we will tell you first." },
        ],
      },
      {
        title: "Our liability",
        blocks: [
          {
            p: "To the extent the law allows, our total liability is limited to what you paid us in the last 3 months.",
          },
        ],
      },
      { title: "Changes", blocks: [{ p: "We will tell you at least 30 days before an important change." }] },
      { title: "Law", blocks: [{ p: "The laws of the Kingdom of Cambodia apply." }] },
      { title: "Contact", blocks: [{ p: `${o.email}, ${o.address}.` }] },
    ],
  },

  deletion: {
    title: "How to delete your PostOne data",
    sections: [
      {
        title: "Disconnect one social account",
        blocks: [
          { steps: ["Log in and open Accounts.", "Next to the account, tap Disconnect.", "Tap Yes, disconnect."] },
          {
            p: "PostOne then stops posting there. It gives the permission back to the platform and deletes it from our database at once. Posts already published stay on that platform.",
          },
        ],
      },
      {
        title: "Delete everything",
        blocks: [
          {
            steps: [
              "Log in and open Settings.",
              "Tap Delete my account.",
              "Write your password and tap Delete everything.",
            ],
          },
          {
            p: "Scheduled posts are cancelled, your social accounts are disconnected, and your files and data are deleted, within 30 days also from our backups. We keep only the payment records that the law requires. Posts already published stay on their platform.",
          },
        ],
      },
      {
        title: "Can't log in?",
        blocks: [{ p: `Email ${o.email} from your account's email address with the subject "Delete my data".` }],
      },
      {
        title: "You can also remove access yourself",
        blocks: [
          {
            list: [
              "Facebook: Settings & privacy → Settings → Business integrations → PostOne → Remove",
              "TikTok: Settings and privacy → Security & permissions → Apps and services permissions → PostOne → Remove access",
              "YouTube: Google security settings (link below) → PostOne → Remove access",
              "Telegram: remove the bot from your channel or group",
            ],
          },
          {
            links: [
              { label: "Google security settings", href: "https://security.google.com/settings/security/permissions" },
            ],
          },
        ],
      },
    ],
  },
});
