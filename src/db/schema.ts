import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Tables from Architecture, section 9. Times are saved in UTC and shown in Phnom Penh time.
// The log in tables (user, session, account, verification) come in task B2, from Better Auth.
// Every table a creator owns carries workspace_id, and every query in core/ must use it.

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const platformEnum = pgEnum("platform", ["facebook", "tiktok", "telegram", "youtube", "instagram"]);
export const connectionEnum = pgEnum("connection", ["BRIDGE", "DIRECT"]);
export const accountStatusEnum = pgEnum("account_status", ["CONNECTED", "NEEDS_RECONNECT", "DISCONNECTED"]);
export const mediaKindEnum = pgEnum("media_kind", ["VIDEO", "PHOTO"]);
export const postKindEnum = pgEnum("post_kind", ["VIDEO", "PHOTO", "TEXT"]);
export const targetStatusEnum = pgEnum("target_status", [
  "DRAFT",
  "SCHEDULED",
  "QUEUED",
  "PUBLISHING",
  "LIVE",
  "NEEDS_ACTION",
  "FAILED",
  "CANCELED",
]);
export const attemptStateEnum = pgEnum("attempt_state", ["SENDING", "ACCEPTED", "SUCCEEDED", "FAILED", "UNKNOWN"]);

export const invitation = pgTable("invitation", {
  id: uuid("id").primaryKey().defaultRandom(),
  codeHash: text("code_hash").notNull().unique(), // the code itself is never stored
  email: text("email").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedByUserId: text("used_by_user_id"),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const workspace = pgTable("workspace", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerUserId: text("owner_user_id").notNull().unique(), // one creator, one workspace
  bridgeProfile: text("bridge_profile").unique(), // random Upload-Post profile name, made at first Connect
  trialEndsAt: ts("trial_ends_at"),
  paidUntil: ts("paid_until"),
  createdAt: createdAt(),
});

export const socialAccount = pgTable(
  "social_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    platform: platformEnum("platform").notNull(),
    connection: connectionEnum("connection").notNull().default("BRIDGE"),
    externalId: text("external_id").notNull(), // e.g. the Facebook Page id
    name: text("name").notNull(),
    status: accountStatusEnum("status").notNull().default("CONNECTED"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("social_account_unique").on(t.workspaceId, t.platform, t.externalId)],
);

export const mediaAsset = pgTable("media_asset", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  r2Key: text("r2_key").notNull().unique(), // random name in a private bucket
  kind: mediaKindEnum("kind").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  width: integer("width"),
  height: integer("height"),
  seconds: numeric("seconds", { precision: 8, scale: 2 }),
  uploaded: boolean("uploaded").notNull().default(false),
  deleteAfter: ts("delete_after"), // set 7 days after every account has finished
  createdAt: createdAt(),
});

export const post = pgTable("post", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  kind: postKindEnum("kind").notNull(),
  caption: text("caption").notNull().default(""), // content: the admin login can't read it
  createdByUserId: text("created_by_user_id").notNull(),
  createdAt: createdAt(),
});

export const postMedia = pgTable(
  "post_media",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => post.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAsset.id),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.position] })],
);

export const postTarget = pgTable(
  "post_target",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => post.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccount.id),
    options: jsonb("options").notNull().default({}), // checked by the platform rules; content
    scheduledAt: ts("scheduled_at"), // the time the creator chose
    runAt: ts("run_at"), // when we try next
    status: targetStatusEnum("status").notNull().default("DRAFT"),
    reason: text("reason"),
    errorCode: text("error_code"),
    link: text("link"), // content: opens the post
    publishedAt: ts("published_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("post_target_due").on(t.status, t.runAt),
    index("post_target_workspace").on(t.workspaceId, t.createdAt),
    index("post_target_daily_limit").on(t.socialAccountId, t.publishedAt),
  ],
);

export const publishAttempt = pgTable(
  "publish_attempt",
  {
    id: uuid("id").primaryKey(), // = the Idempotency-Key and request_id
    targetId: uuid("target_id")
      .notNull()
      .references(() => postTarget.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    state: attemptStateEnum("state").notNull().default("SENDING"),
    errorCode: text("error_code"),
    sentAt: ts("sent_at"),
    checkedAt: ts("checked_at"),
    finishedAt: ts("finished_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("publish_attempt_number").on(t.targetId, t.number),
    // The last protection against double posts: only one unfinished attempt per target.
    uniqueIndex("publish_attempt_one_open")
      .on(t.targetId)
      .where(sql`${t.state} in ('SENDING', 'ACCEPTED', 'UNKNOWN')`),
  ],
);

export const webhookDelivery = pgTable("webhook_delivery", {
  deliveryId: text("delivery_id").primaryKey(), // a repeat is ignored
  event: text("event").notNull(),
  requestId: text("request_id"),
  receivedAt: ts("received_at").notNull().defaultNow(),
  // No body: it contains the caption.
});

export const payment = pgTable("payment", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("USD"),
  khqrReference: text("khqr_reference"),
  paidUntil: ts("paid_until").notNull(),
  recordedByUserId: text("recorded_by_user_id").notNull(),
  createdAt: createdAt(),
});

export const adminLog = pgTable("admin_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorUserId: text("actor_user_id").notNull(),
  action: text("action").notNull(),
  details: jsonb("details").notNull().default({}), // IDs and statuses only, never content
  createdAt: createdAt(),
});
