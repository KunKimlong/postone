import type { Platform, PostKind, Target } from "@/platforms";

// How we reach the platforms. Today there is one connector, Upload-Post (Architecture, section 5).

export type ConnectedAccount = {
  platform: Platform;
  name: string;
  handle?: string;
  needsReconnect: boolean;
  /** A made-up account from the fake connector. Never show it as connected. */
  isTest?: boolean;
};

export type FacebookPage = { id: string; name: string };
export type TikTokSettings = { privacyOptions: string[]; maxVideoSeconds?: number };

export type AccountsOverview = {
  profileExists: boolean;
  accounts: ConnectedAccount[];
  facebookPages: FacebookPage[];
  facebookPagesProblem?: string;
  tiktok?: TikTokSettings;
  tiktokProblem?: string;
};

export type PublishRequest = {
  attemptId: string; // used as both Idempotency-Key and request_id
  kind: PostKind;
  caption: string;
  files: File[];
  target: Target;
  facebookVideoType?: "REELS" | "VIDEO";
};

export type PublishAnswer =
  | { kind: "accepted" }
  | { kind: "failed"; reason: string; code?: string; canRetry: boolean } // certainly not posted
  | { kind: "unknown" }; // no clear answer: check the status, don't send again

export type PublishResult =
  | { state: "not_found" } // they never got it: only then may the same attempt be sent again
  | { state: "publishing" }
  | { state: "live"; url?: string } // no url yet: "Posted, link coming"
  | { state: "needs_action"; reason: string; code?: string }
  | { state: "failed"; reason: string; code?: string };

export interface PublisherConnector {
  isConfigured(): boolean;
  getAccounts(): Promise<AccountsOverview>;
  startConnect(platforms: Platform[], returnUrl: string): Promise<{ url: string }>;
  connectTelegram(input: { botToken: string; chatId: string; name?: string }): Promise<void>;
  publish(request: PublishRequest): Promise<PublishAnswer>;
  getResult(attemptId: string, platform: Platform): Promise<PublishResult>;
}
