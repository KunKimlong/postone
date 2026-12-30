CREATE TABLE "account_token" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"access_sealed" text NOT NULL,
	"refresh_sealed" text NOT NULL,
	"access_ends_at" timestamp with time zone NOT NULL,
	"refresh_ends_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "publish_attempt" ADD COLUMN "remote_id" text;--> statement-breakpoint
ALTER TABLE "account_token" ADD CONSTRAINT "account_token_account_id_social_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."social_account"("id") ON DELETE cascade ON UPDATE no action;