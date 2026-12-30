// What the admin page's own database login may do (Architecture, section 10).
// Everything not listed is refused by PostgreSQL. Left out on purpose, because they are content:
// post.caption, post_target.options, post_target.link, media_asset (all of it) and post_media.
// Password hashes, sessions and two-factor secrets are left out too.

export const ADMIN_ROLE = "postone_admin";

export const ADMIN_GRANTS: { table: string; select?: string[]; insert?: string[]; update?: string[] }[] = [
  { table: "user", select: ["id", "name", "email", "role", "language", "created_at"] },
  {
    table: "workspace",
    select: ["id", "owner_user_id", "trial_ends_at", "paid_until", "access_ended_at", "deletion_requested_at"],
    update: ["trial_ends_at", "paid_until", "access_ended_at", "trial_reminder_at"],
  },
  { table: "social_account", select: ["id", "workspace_id", "platform", "in_use", "status", "created_at"] },
  { table: "post", select: ["id", "workspace_id", "kind", "created_at"] },
  {
    table: "post_target",
    select: [
      "id",
      "post_id",
      "workspace_id",
      "social_account_id",
      "scheduled_at",
      "run_at",
      "status",
      "reason",
      "error_code",
      "published_at",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "invitation",
    select: ["id", "email", "role", "trial_days", "expires_at", "used_at", "created_at"],
    insert: [
      "id",
      "code_hash",
      "email",
      "role",
      "trial_days",
      "expires_at",
      "used_by_user_id",
      "used_at",
      "created_at",
    ],
    update: ["expires_at"],
  },
  {
    table: "payment",
    select: [
      "id",
      "workspace_id",
      "payer_name",
      "amount_cents",
      "currency",
      "khqr_reference",
      "paid_until",
      "created_at",
    ],
    insert: [
      "id",
      "workspace_id",
      "payer_name",
      "amount_cents",
      "currency",
      "khqr_reference",
      "paid_until",
      "recorded_by_user_id",
      "created_at",
    ],
  },
  {
    table: "admin_log",
    select: ["id", "actor_user_id", "action", "details", "created_at"],
    insert: ["id", "actor_user_id", "action", "details", "created_at"],
  },
  { table: "email_delivery", select: ["id", "kind", "to_email", "ok", "problem", "created_at"] },
  { table: "heartbeat", select: ["name", "at"] },
];
