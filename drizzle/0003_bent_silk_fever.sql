CREATE TABLE "agent_models" (
	"id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"model_id" text NOT NULL,
	"label" text NOT NULL,
	"is_reasoning" boolean NOT NULL,
	"is_default" boolean NOT NULL,
	"enabled" boolean NOT NULL,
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
ALTER TABLE "agent_models" ADD CONSTRAINT "agent_models_provider_id_agent_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."agent_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_models_provider_model_unique" ON "agent_models" USING btree ("provider_id","model_id");--> statement-breakpoint
CREATE INDEX "agent_models_provider_order_idx" ON "agent_models" USING btree ("provider_id","sort_order","id");--> statement-breakpoint
CREATE INDEX "agent_providers_updated_idx" ON "agent_providers" USING btree ("updated_at","id");