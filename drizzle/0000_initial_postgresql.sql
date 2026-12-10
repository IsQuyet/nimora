CREATE TABLE "agent_conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"user_id" text,
	"post_id" text,
	"model" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_global_usage_daily" (
	"usage_date" text PRIMARY KEY NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"token_count" integer DEFAULT 0 NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_messages" (
	"conversation_id" text NOT NULL,
	"id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"role" text NOT NULL,
	"parts" jsonb NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "agent_messages_pk" PRIMARY KEY("conversation_id","id")
);
--> statement-breakpoint
CREATE TABLE "agent_models" (
	"id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"model_id" text NOT NULL,
	"label" text NOT NULL,
	"is_reasoning" boolean NOT NULL,
	"is_default" boolean NOT NULL,
	"enabled" boolean NOT NULL,
	"public_enabled" boolean DEFAULT false NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_providers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"protocol" text NOT NULL,
	"base_url" text,
	"encrypted_api_key" text NOT NULL,
	"api_key_mask" text NOT NULL,
	"enabled" boolean NOT NULL,
	"stateless_store" boolean NOT NULL,
	"created_at" text NOT NULL,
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
CREATE TABLE "agent_quota_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"public_chat_enabled" boolean DEFAULT false NOT NULL,
	"daily_request_limit" integer NOT NULL,
	"daily_token_limit" integer NOT NULL,
	"max_steps_per_run" integer NOT NULL,
	"cooldown_seconds" integer NOT NULL,
	"tripped_at" text,
	"tripped_reason" text,
	"writing_memory" text DEFAULT '' NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" text,
	"conversation_id" text NOT NULL,
	"user_id" text,
	"model" text NOT NULL,
	"step_count" integer NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"stopped_by" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "agent_runs_run_id_unique" UNIQUE("run_id")
);
--> statement-breakpoint
CREATE TABLE "agent_usage_daily" (
	"user_id" text NOT NULL,
	"usage_date" text NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"token_count" integer DEFAULT 0 NOT NULL,
	"in_flight_until" text,
	"last_request_at" text,
	"updated_at" text NOT NULL,
	CONSTRAINT "agent_usage_daily_pk" PRIMARY KEY("user_id","usage_date")
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"idToken" text,
	"accessTokenExpiresAt" timestamp with time zone,
	"refreshTokenExpiresAt" timestamp with time zone,
	"scope" text,
	"password" text,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ip_controls" (
	"ip" text PRIMARY KEY NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"userId" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"emailVerified" boolean NOT NULL,
	"image" text,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "user_controls" (
	"user_id" text PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comment_notification_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"encrypted_webhook_url" text DEFAULT '' NOT NULL,
	"webhook_url_mask" text DEFAULT '' NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"user_id" text NOT NULL,
	"parent_id" text,
	"reply_to_user_id" text,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gallery_items" (
	"id" text PRIMARY KEY NOT NULL,
	"media_id" text NOT NULL,
	"title" text NOT NULL,
	"caption" text NOT NULL,
	"location" text NOT NULL,
	"taken_at" text,
	"status" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	"published_at" text
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" text PRIMARY KEY NOT NULL,
	"original_name" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"sha256" text NOT NULL,
	"state" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "media_assets_type_check" CHECK ("media_assets"."media_type" in ('image/jpeg', 'image/png', 'image/gif', 'image/webp')),
	CONSTRAINT "media_assets_byte_size_check" CHECK ("media_assets"."byte_size" > 0 and "media_assets"."byte_size" <= 10485760),
	CONSTRAINT "media_assets_dimensions_check" CHECK ("media_assets"."width" > 0 and "media_assets"."height" > 0 and "media_assets"."width"::bigint * "media_assets"."height"::bigint <= 40000000),
	CONSTRAINT "media_assets_state_check" CHECK ("media_assets"."state" in ('pending', 'ready'))
);
--> statement-breakpoint
CREATE TABLE "media_storage_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"mode" text NOT NULL,
	"bucket" text NOT NULL,
	"region" text NOT NULL,
	"endpoint" text,
	"access_key_id" text NOT NULL,
	"encrypted_secret_access_key" text NOT NULL,
	"secret_access_key_mask" text NOT NULL,
	"key_prefix" text NOT NULL,
	"force_path_style" boolean NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_drafts" (
	"post_id" text PRIMARY KEY NOT NULL,
	"revision_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_mermaid_svgs" (
	"post_id" text NOT NULL,
	"source_hash" text NOT NULL,
	"light_svg" text NOT NULL,
	"dark_svg" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "post_mermaid_svgs_pk" PRIMARY KEY("post_id","source_hash")
);
--> statement-breakpoint
CREATE TABLE "post_publication_media" (
	"post_id" text NOT NULL,
	"publication_id" integer NOT NULL,
	"media_id" text NOT NULL,
	CONSTRAINT "post_publication_media_pk" PRIMARY KEY("post_id","publication_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "post_publications" (
	"id" serial PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"revision_id" integer NOT NULL,
	"published_at" text NOT NULL,
	CONSTRAINT "post_publications_post_id_id_unique" UNIQUE("post_id","id"),
	CONSTRAINT "post_publications_post_id_revision_id_id_unique" UNIQUE("post_id","revision_id","id")
);
--> statement-breakpoint
CREATE TABLE "post_published" (
	"post_id" text PRIMARY KEY NOT NULL,
	"publication_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_revisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"body" text NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"cover_image" text DEFAULT '' NOT NULL,
	"custom_published_at" text,
	"created_at" text NOT NULL,
	"source" text NOT NULL,
	"restored_from_revision_id" integer,
	CONSTRAINT "post_revisions_post_id_id_unique" UNIQUE("post_id","id"),
	CONSTRAINT "post_revisions_source_check" CHECK ("post_revisions"."source" in ('create', 'save', 'publish', 'import', 'restore', 'migration')),
	CONSTRAINT "post_revisions_restore_check" CHECK (("post_revisions"."source" = 'restore') = ("post_revisions"."restored_from_revision_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "post_write_receipts" (
	"operation_id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"request_hash" text NOT NULL,
	"revision_id" integer NOT NULL,
	"publication_id" integer
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_preferences" (
	"key" text PRIMARY KEY NOT NULL,
	"default_locale" text DEFAULT 'auto' NOT NULL,
	"editor_diff_gutter" boolean DEFAULT true NOT NULL,
	"accent_mode" text DEFAULT 'neutral' NOT NULL,
	"accent_hue" integer,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"sort_order" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_home_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"section_key" text NOT NULL,
	"item_kind" text NOT NULL,
	"item_id" text NOT NULL,
	"visible" boolean NOT NULL,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_home_sections" (
	"section_key" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"visible" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"source_mode" text NOT NULL,
	"max_items" integer NOT NULL,
	"max_columns" integer,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_bootstrap_state" (
	"key" text PRIMARY KEY NOT NULL,
	"core_seeded_at" text,
	"gallery_seeded_at" text,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_messages" ADD CONSTRAINT "agent_messages_conversation_id_agent_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agent_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_models" ADD CONSTRAINT "agent_models_provider_id_agent_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."agent_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_id_agent_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agent_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_usage_daily" ADD CONSTRAINT "agent_usage_daily_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_controls" ADD CONSTRAINT "user_controls_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_parent_id_post_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."post_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_reply_to_user_id_user_id_fk" FOREIGN KEY ("reply_to_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gallery_items" ADD CONSTRAINT "gallery_items_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_drafts" ADD CONSTRAINT "post_drafts_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_drafts" ADD CONSTRAINT "post_drafts_post_id_revision_id_post_revisions_post_id_id_fk" FOREIGN KEY ("post_id","revision_id") REFERENCES "public"."post_revisions"("post_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_mermaid_svgs" ADD CONSTRAINT "post_mermaid_svgs_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_publication_media" ADD CONSTRAINT "post_publication_media_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_publication_media" ADD CONSTRAINT "post_publication_media_post_id_publication_id_post_publications_post_id_id_fk" FOREIGN KEY ("post_id","publication_id") REFERENCES "public"."post_publications"("post_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_publications" ADD CONSTRAINT "post_publications_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_publications" ADD CONSTRAINT "post_publications_post_id_revision_id_post_revisions_post_id_id_fk" FOREIGN KEY ("post_id","revision_id") REFERENCES "public"."post_revisions"("post_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_published" ADD CONSTRAINT "post_published_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_published" ADD CONSTRAINT "post_published_post_id_publication_id_post_publications_post_id_id_fk" FOREIGN KEY ("post_id","publication_id") REFERENCES "public"."post_publications"("post_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_revisions" ADD CONSTRAINT "post_revisions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_revisions" ADD CONSTRAINT "post_revisions_post_id_restored_from_revision_id_post_revisions_post_id_id_fk" FOREIGN KEY ("post_id","restored_from_revision_id") REFERENCES "public"."post_revisions"("post_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_write_receipts" ADD CONSTRAINT "post_write_receipts_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_write_receipts" ADD CONSTRAINT "post_write_receipts_post_id_revision_id_post_revisions_post_id_id_fk" FOREIGN KEY ("post_id","revision_id") REFERENCES "public"."post_revisions"("post_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_write_receipts" ADD CONSTRAINT "post_write_receipts_post_id_revision_id_publication_id_post_publications_post_id_revision_id_id_fk" FOREIGN KEY ("post_id","revision_id","publication_id") REFERENCES "public"."post_publications"("post_id","revision_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_home_items" ADD CONSTRAINT "site_home_items_section_key_site_home_sections_section_key_fk" FOREIGN KEY ("section_key") REFERENCES "public"."site_home_sections"("section_key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_conversations_updated_idx" ON "agent_conversations" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "agent_conversations_post_updated_idx" ON "agent_conversations" USING btree ("post_id","updated_at","id");--> statement-breakpoint
CREATE INDEX "agent_conversations_user_updated_idx" ON "agent_conversations" USING btree ("user_id","updated_at","id");--> statement-breakpoint
CREATE INDEX "agent_messages_order_idx" ON "agent_messages" USING btree ("conversation_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_models_provider_model_unique" ON "agent_models" USING btree ("provider_id","model_id");--> statement-breakpoint
CREATE INDEX "agent_models_provider_order_idx" ON "agent_models" USING btree ("provider_id","sort_order","id");--> statement-breakpoint
CREATE INDEX "agent_providers_updated_idx" ON "agent_providers" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "agent_public_ip_usage_date_tokens_idx" ON "agent_public_ip_usage_daily" USING btree ("usage_date","token_count");--> statement-breakpoint
CREATE INDEX "agent_runs_conversation_idx" ON "agent_runs" USING btree ("conversation_id","id");--> statement-breakpoint
CREATE INDEX "agent_runs_user_idx" ON "agent_runs" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "post_comments_post_status_created_idx" ON "post_comments" USING btree ("post_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "post_comments_user_created_idx" ON "post_comments" USING btree ("user_id","created_at","id");--> statement-breakpoint
CREATE INDEX "post_comments_parent_idx" ON "post_comments" USING btree ("parent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "gallery_items_media_id_idx" ON "gallery_items" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "gallery_items_status_published_at_idx" ON "gallery_items" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "post_publication_media_media_id_idx" ON "post_publication_media" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "post_revisions_history_idx" ON "post_revisions" USING btree ("post_id","created_at","id");--> statement-breakpoint
CREATE INDEX "post_write_receipts_post_id_idx" ON "post_write_receipts" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "site_entries_kind_order_idx" ON "site_entries" USING btree ("kind","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_home_items_section_kind_item_unique" ON "site_home_items" USING btree ("section_key","item_kind","item_id");--> statement-breakpoint
CREATE INDEX "site_home_items_section_order_idx" ON "site_home_items" USING btree ("section_key","sort_order","id");