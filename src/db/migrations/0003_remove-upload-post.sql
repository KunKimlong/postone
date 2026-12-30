ALTER TABLE "webhook_delivery" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "webhook_delivery" CASCADE;--> statement-breakpoint
ALTER TABLE "workspace" DROP CONSTRAINT "workspace_bridge_profile_unique";--> statement-breakpoint
ALTER TABLE "social_account" DROP COLUMN "connection";--> statement-breakpoint
ALTER TABLE "workspace" DROP COLUMN "bridge_profile";--> statement-breakpoint
DROP TYPE "public"."connection";