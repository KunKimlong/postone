import { z } from "zod";

const empty = z.object({}).strict();

/** The options of one account, exactly as src/platforms describes them. */
export const targetSchema = z.discriminatedUnion("platform", [
  z.object({ platform: z.literal("facebook"), options: empty }),
  z.object({ platform: z.literal("telegram"), options: empty }),
  z.object({
    platform: z.literal("tiktok"),
    options: z.object({
      privacy: z.string().max(50),
      allowComments: z.boolean(),
      allowDuet: z.boolean(),
      allowStitch: z.boolean(),
      promotes: z.boolean().default(false),
      paidPromotion: z.boolean(),
      ownBrand: z.boolean(),
    }),
  }),
  z.object({
    platform: z.literal("youtube"),
    options: z.object({
      title: z.string().max(500),
      privacy: z.enum(["public", "unlisted", "private", ""]),
      paidPromotion: z.boolean().nullable(),
      madeForKids: z.boolean().nullable(),
    }),
  }),
]);

export const newPostSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["video", "photo", "text"]),
  caption: z.string().max(63_206, "invalid"),
  mediaIds: z.array(z.uuid()).max(35),
  targets: z
    .array(z.object({ accountId: z.uuid(), target: targetSchema }))
    .min(1, "noTargets")
    .max(30),
  scheduledAt: z.iso.datetime().nullable(),
});

export const targetActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("post-now") }),
  z.object({ action: z.literal("reschedule"), at: z.iso.datetime() }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("mark-posted") }),
]);
