CREATE TABLE "ip_proxy_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"mode" text DEFAULT 'off' NOT NULL,
	"custom_header" text DEFAULT '' NOT NULL,
	"updated_at" text NOT NULL
);
