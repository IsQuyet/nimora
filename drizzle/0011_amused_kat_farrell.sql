CREATE TABLE "agent_blocked_ips" (
	"ip" text PRIMARY KEY NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_global_usage_daily" (
	"usage_date" text PRIMARY KEY NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"token_count" integer DEFAULT 0 NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_public_ip_usage_daily" (
	"usage_date" text NOT NULL,
	"client_ip" text NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"token_count" integer DEFAULT 0 NOT NULL,
	"last_seen_at" text NOT NULL,
	CONSTRAINT "agent_public_ip_usage_daily_pk" PRIMARY KEY("usage_date","client_ip")
);
--> statement-breakpoint
ALTER TABLE "agent_quota_settings" ADD COLUMN "tripped_at" text;--> statement-breakpoint
ALTER TABLE "agent_quota_settings" ADD COLUMN "tripped_reason" text;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "run_id" text;--> statement-breakpoint
CREATE INDEX "agent_public_ip_usage_date_tokens_idx" ON "agent_public_ip_usage_daily" USING btree ("usage_date","token_count");--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_run_id_unique" UNIQUE("run_id");