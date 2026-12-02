CREATE TABLE "post_mermaid_svgs" (
	"post_id" text NOT NULL,
	"source_hash" text NOT NULL,
	"light_svg" text NOT NULL,
	"dark_svg" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "post_mermaid_svgs_pk" PRIMARY KEY("post_id","source_hash")
);
--> statement-breakpoint
ALTER TABLE "post_mermaid_svgs" ADD CONSTRAINT "post_mermaid_svgs_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;