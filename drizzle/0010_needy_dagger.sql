CREATE TABLE "comment_notification_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"encrypted_webhook_url" text DEFAULT '' NOT NULL,
	"webhook_url_mask" text DEFAULT '' NOT NULL,
	"updated_at" text NOT NULL
);
