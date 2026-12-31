ALTER TABLE "admin_log" ALTER COLUMN "actor_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment" ALTER COLUMN "recorded_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_log" ADD CONSTRAINT "admin_log_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_used_by_user_id_user_id_fk" FOREIGN KEY ("used_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_recorded_by_user_id_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post" ADD CONSTRAINT "post_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_log_actor" ON "admin_log" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "invitation_used_by" ON "invitation" USING btree ("used_by_user_id");--> statement-breakpoint
CREATE INDEX "payment_workspace" ON "payment" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_recorded_by" ON "payment" USING btree ("recorded_by_user_id");--> statement-breakpoint
CREATE INDEX "post_workspace" ON "post" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "post_created_by" ON "post" USING btree ("created_by_user_id");