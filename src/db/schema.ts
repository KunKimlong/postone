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
// Every table a creator owns carries workspace_id, and every query in core/ must use it.
// A new column that holds content (caption, title, link, file) must stay out of ADMIN_GRANTS in admin-grants.ts.

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const platformEnum = pgEnum("platform", ["facebook", "tiktok", "telegram", "youtube", "instagram"]);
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

// ---- Log in. Better Auth decides these columns ----

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role", { enum: ["creator", "admin"] })
    .notNull()
    .default("creator"),
  language: text("language", { enum: ["km", "en"] })
    .notNull()
    .default("km"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    token: text("token").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    password: text("password"), // a hash, never the password
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier").on(t.identifier)],
);

export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    secret: text("secret").notNull(), // encrypted by Better Auth
    backupCodes: text("backup_codes").notNull(),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
  },
  (t) => [index("two_factor_user").on(t.userId)],
);

// ---- PostOne ----

export const invitation = pgTable("invitation", {
  id: uuid("id").primaryKey().defaultRandom(),
  codeHash: text("code_hash").notNull().unique(), // the code itself is never stored
  email: text("email").notNull(),
  role: text("role", { enum: ["creator", "admin"] })
    .notNull()
    .default("creator"),
  trialDays: integer("trial_days").notNull().default(14),
  expiresAt: ts("expires_at").notNull(),
  usedByUserId: text("used_by_user_id"),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const workspace = pgTable("workspace", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerUserId: text("owner_user_id")
    .notNull()
    .unique() // one creator, one workspace
    .references(() => user.id, { onDelete: "cascade" }),
  trialEndsAt: ts("trial_ends_at"),
  paidUntil: ts("paid_until"),
  trialReminderAt: ts("trial_reminder_at"), // when "your trial ends soon" was sent
  accessEndedAt: ts("access_ended_at"), // when the worker stopped the scheduled posts
  lastFailureEmailAt: ts("last_failure_email_at"), // one email for many failures
  deletionRequestedAt: ts("deletion_requested_at"), // "Delete my account": the worker finishes it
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
    externalId: text("external_id").notNull(), // the platform's own ID, e.g. the Facebook Page id
    name: text("name").notNull(),
    inUse: boolean("in_use").notNull().default(true), // the creator ticks which Facebook Pages to use
    status: accountStatusEnum("status").notNull().default("CONNECTED"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("social_account_unique").on(t.workspaceId, t.platform, t.externalId)],
);

/** What a creator allowed at the platform. Locked with server/seal.ts, and never for the admin login. */
export const accountToken = pgTable("account_token", {
  accountId: uuid("account_id")
    .primaryKey()
    .references(() => socialAccount.id, { onDelete: "cascade" }),
  accessSealed: text("access_sealed").notNull(),
  refreshSealed: text("refresh_sealed").notNull(),
  accessEndsAt: ts("access_ends_at").notNull(),
  refreshEndsAt: ts("refresh_ends_at").notNull(),
  updatedAt: updatedAt(),
});

export const mediaAsset = pgTable(
  "media_asset",
  {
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
    seconds: numeric("seconds", { precision: 8, scale: 2, mode: "number" }),
    uploadId: text("upload_id"), // the upload in parts that isn't finished
    uploaded: boolean("uploaded").notNull().default(false),
    deletedAt: ts("deleted_at"), // the file is gone from storage
    createdAt: createdAt(),
  },
  (t) => [index("media_asset_workspace").on(t.workspaceId)],
);

export const post = pgTable("post", {
  id: uuid("id").primaryKey(), // made by the browser, so tapping "Post" twice saves one post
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
      .references(() => mediaAsset.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.position] }), index("post_media_media").on(t.mediaId)],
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
      .references(() => socialAccount.id, { onDelete: "cascade" }),
    options: jsonb("options").notNull().default({}), // checked by the platform rules; content
    scheduledAt: ts("scheduled_at"), // the time the creator chose
    runAt: ts("run_at"), // when we try next
    status: targetStatusEnum("status").notNull().default("DRAFT"),
    reason: text("reason"), // our own code from core/posts/reasons.ts, translated on the screen
    errorCode: text("error_code"), // the platform's code
    link: text("link"), // content: opens the post
    publishedAt: ts("published_at"),
    autoRetries: integer("auto_retries").notNull().default(0),
    alertedAt: ts("alerted_at"), // Telegram message to Long
    emailedAt: ts("emailed_at"), // email to the creator
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("post_target_due").on(t.status, t.runAt),
    index("post_target_workspace").on(t.workspaceId, t.createdAt),
    index("post_target_post").on(t.postId),
    index("post_target_daily_limit").on(t.socialAccountId, t.publishedAt),
  ],
);

export const publishAttempt = pgTable(
  "publish_attempt",
  {
    id: uuid("id").primaryKey(),
    targetId: uuid("target_id")
      .notNull()
      .references(() => postTarget.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    state: attemptStateEnum("state").notNull().default("SENDING"),
    errorCode: text("error_code"),
    remoteId: text("remote_id"), // the platform's own ID, saved before the video is sent
    sentAt: ts("sent_at"),
    checkedAt: ts("checked_at"),
    nextCheckAt: ts("next_check_at"), // empty when there is nothing left to ask
    finishedAt: ts("finished_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("publish_attempt_number").on(t.targetId, t.number),
    // The last protection against double posts: only one unfinished attempt per target.
    uniqueIndex("publish_attempt_one_open")
      .on(t.targetId)
      .where(sql`${t.state} in ('SENDING', 'ACCEPTED', 'UNKNOWN')`),
    index("publish_attempt_next_check").on(t.nextCheckAt),
  ],
);

export const payment = pgTable("payment", {
  id: uuid("id").primaryKey().defaultRandom(),
  // The record stays as long as the law requires, also after the account is deleted.
  workspaceId: uuid("workspace_id").references(() => workspace.id, { onDelete: "set null" }),
  payerName: text("payer_name").notNull().default(""),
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

// Emails sent: for the daily limit, and so Long sees an address that doesn't work. Never the text.
export const emailDelivery = pgTable(
  "email_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    toEmail: text("to_email").notNull(),
    ok: boolean("ok").notNull(),
    problem: text("problem"),
    createdAt: createdAt(),
  },
  (t) => [index("email_delivery_day").on(t.kind, t.createdAt)],
);

// The outside monitor sees when the worker stops (Architecture, section 11).
export const heartbeat = pgTable("heartbeat", {
  name: text("name").primaryKey(),
  at: ts("at").notNull(),
});
