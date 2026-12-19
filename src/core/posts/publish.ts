import "server-only";

import { z } from "zod";
import { connector, type PublishAnswer } from "@/connectors";
import {
  PLATFORMS,
  RULES,
  checkTarget,
  facebookVideoType,
  type AccountInfo,
  type MediaInfo,
  type Platform,
  type Target,
} from "@/platforms";

// "Post now": each account gets its own request and its own attempt ID (Architecture, section 6).
// There is no database yet, so nothing is scheduled or saved.

const targetSchema = z.discriminatedUnion("platform", [
  z.object({ platform: z.literal("facebook"), options: z.object({ pageId: z.string().max(100) }) }),
  z.object({
    platform: z.literal("tiktok"),
    options: z.object({
      privacy: z.string(),
      allowComments: z.boolean(),
      allowDuet: z.boolean(),
      allowStitch: z.boolean(),
    }),
  }),
  z.object({ platform: z.literal("telegram"), options: z.object({}).strict() }),
]);

export const postSchema = z.object({
  kind: z.enum(["video", "photo", "text"]),
  caption: z.string().max(63_206),
  targets: z.array(targetSchema).min(1, "Choose at least one place to post."),
  video: z
    .object({ width: z.number().positive(), height: z.number().positive(), seconds: z.number().positive() })
    .optional(),
});

export type PostInput = z.infer<typeof postSchema>;

export type TargetOutcome = {
  platform: Platform;
  attemptId?: string;
  answer: PublishAnswer | { kind: "refused"; problems: string[] };
};

/** The post itself is wrong. Nothing was sent. */
export class InvalidPostError extends Error {}

export async function publishNow(input: PostInput, files: File[]): Promise<TargetOutcome[]> {
  const { kind, caption } = input;
  const invalid = (message: string) => {
    throw new InvalidPostError(message);
  };

  if (kind === "text" && files.length) invalid("A text post has no files.");
  if (kind === "video" && files.length !== 1) invalid("A video post needs exactly one video.");
  if (kind === "photo" && files.length < 1) invalid("Choose at least one photo.");
  if (kind === "video" && !files[0].type.startsWith("video/")) invalid("This file is not a video.");
  if (kind === "photo" && files.some((f) => !f.type.startsWith("image/"))) invalid("Only photos can be added.");

  // Check the accounts again just before sending: a TikTok choice may no longer be allowed.
  const overview = await connector.getAccounts();
  const account: AccountInfo = {
    facebookPageIds: overview.facebookPages.map((p) => p.id),
    tiktokPrivacyOptions: overview.tiktok?.privacyOptions,
    tiktokMaxVideoSeconds: overview.tiktok?.maxVideoSeconds,
  };
  const connected = new Set(overview.accounts.map((a) => a.platform));
  const media: MediaInfo = {
    count: files.length,
    largestBytes: Math.max(0, ...files.map((f) => f.size)),
    video: input.video,
  };

  const seen = new Set<Platform>();
  return Promise.all(
    input.targets.map(async (target: Target): Promise<TargetOutcome> => {
      const { platform } = target;
      const unsupported = RULES[platform].unsupported(kind);
      const check = checkTarget(target, { kind, caption, media, account });
      const refused = [
        seen.has(platform) && "This place is listed twice.",
        !connected.has(platform) && "This account is not connected.",
        unsupported,
        ...(check.ok ? [] : check.problems),
      ].filter((p): p is string => typeof p === "string");
      seen.add(platform);
      if (refused.length) return { platform, answer: { kind: "refused", problems: [...new Set(refused)] } };

      // A new attempt ID for every attempt. It is both the Idempotency-Key and the request_id.
      const attemptId = crypto.randomUUID();
      const answer = await connector.publish({
        attemptId,
        kind,
        caption,
        files,
        target,
        facebookVideoType: kind === "video" && input.video ? facebookVideoType(input.video) : undefined,
      });
      return { platform, attemptId, answer };
    }),
  );
}

export function isPlatform(value: string | null): value is Platform {
  return value !== null && (PLATFORMS as string[]).includes(value);
}

/** Asks the connector what happened to one attempt. Never sends anything. */
export function getPostResult(attemptId: string, platform: Platform) {
  return connector.getResult(attemptId, platform);
}
