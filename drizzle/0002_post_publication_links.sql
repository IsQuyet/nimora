CREATE TABLE "post_publication_links" (
	"post_id" text NOT NULL,
	"publication_id" integer NOT NULL,
	"target_post_id" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "post_publication_links_pk" PRIMARY KEY("post_id","publication_id","target_post_id")
);
--> statement-breakpoint
ALTER TABLE "post_publication_links" ADD CONSTRAINT "post_publication_links_post_id_publication_id_post_publications_post_id_id_fk" FOREIGN KEY ("post_id","publication_id") REFERENCES "public"."post_publications"("post_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_publication_links_target_post_id_idx" ON "post_publication_links" USING btree ("target_post_id");