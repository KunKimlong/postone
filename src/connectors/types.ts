import type { Reason } from "@/lib/reasons";
import type { MediaInfo, Platform, PostingOptions, PostKind, Target } from "@/platforms";

// How we reach the platforms: straight, with PostOne's own app at each platform.

/** One connected account. `id` is ours, `externalId` is the platform's own and never changes. */
export type AccountRef = { id: string; platform: Platform; externalId: string };

/** The permission a creator gave us. Never sent to the browser, never logged. `refresh` renews it or takes it back. */
export type Tokens = { access: string; refresh: string; accessEndsAt: Date; refreshEndsAt: Date };

export type ConnectedAccount = { externalId: string; name: string; tokens?: Tokens };

export type MediaFile = {
  /** A new signed link for this attempt. */
  link: () => Promise<string>;
  mimeType: string;
  sizeBytes: number;
};

export type PublishRequest = {
  attemptId: string;
  account: AccountRef;
  kind: PostKind;
  caption: string;
  files: MediaFile[];
  video?: MediaInfo["video"];
  target: Target;
  /** Saves the platform's own ID of this attempt. Must be called before anything that can become a post is sent.
   *  Can be called again with a better ID. */
  starts: (remoteId: string) => Promise<void>;
};

/** What we know about an attempt when we ask for its result. No remoteId: nothing was sent. */
export type SentAttempt = {
  attemptId: string;
  account: AccountRef;
  remoteId: string | null;
  sentAt: Date;
  sizeBytes: number; // of all files together
};

/** What to do about an error (Architecture, section 7). */
export type ErrorGroup =
  | "temporary" // try again by ourselves
  | "limit" // the creator posts it later
  | "connection" // the creator reconnects
  | "content" // the creator changes something
  | "maybe_posted" // never try again by ourselves
  | "ours" // Long must fix it
  | "unknown";

export type Failure = { group: ErrorGroup; reason: Reason; code?: string };

export type PublishAnswer =
  | { kind: "accepted" }
  | ({ kind: "failed" } & Failure) // certainly not posted
  | { kind: "unknown" }; // no clear answer: check the status, don't send again

export type PublishResult =
  | { state: "not_found" } // certainly not posted, and it can't be posted later: only then may it be sent again
  | { state: "publishing"; unsure?: true } // unsure: it may still turn out that it never arrived completely
  | { state: "live"; url?: string } // no url yet: "Posted, link coming"
  | { state: "in_tiktok_app" } // a draft, not a post
  | ({ state: "failed" } & Failure);

/** The platform refused or didn't answer, outside of publishing. */
export class ConnectorError extends Error {
  constructor(readonly failure: Failure) {
    super(failure.code ?? failure.reason);
  }
}

/** One log in at a platform. `state` and `verifier` are random and used once. */
export type ConnectStart = { state: string; verifier: string; redirectUri: string };

export interface PublisherConnector {
  /** What a creator can connect now. Empty when the server has no keys. */
  platforms(): Platform[];
  /** Longer than any send can take. After this, an attempt without an answer is checked. */
  sendLimitMs: number;
  /** The platform's own page, where the creator logs in and allows PostOne. */
  connectUrl(platform: Platform, start: ConnectStart): string;
  /** The creator came back with a code. One log in can bring several accounts, such as Facebook Pages. */
  finishConnect(platform: Platform, input: ConnectStart & { code: string }): Promise<ConnectedAccount[]>;
  /** Only Telegram: the creator gives the token of their own bot, and the channel or group. */
  connectBot?(input: { token: string; chat: string }): Promise<ConnectedAccount>;
  getOptions(account: AccountRef): Promise<PostingOptions>;
  publish(request: PublishRequest): Promise<PublishAnswer>;
  getResult(attempt: SentAttempt, now?: Date): Promise<PublishResult>;
  /** Takes back the permission at the platform. Fine to repeat. */
  disconnect(account: AccountRef): Promise<void>;
}
