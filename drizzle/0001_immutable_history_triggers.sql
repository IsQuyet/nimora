CREATE OR REPLACE FUNCTION reject_immutable_post_history()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '%', TG_ARGV[0];
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION guard_immutable_post_versions()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.date IS NULL
     AND NEW.date IS NOT NULL
     AND NEW.id = OLD.id
     AND NEW.post_id = OLD.post_id
     AND NEW.seq = OLD.seq
     AND NEW.title = OLD.title
     AND NEW.body = OLD.body
     AND NEW.category = OLD.category
     AND NEW.tags = OLD.tags
     AND NEW.cover_image = OLD.cover_image
     AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Post versions are immutable';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER post_versions_immutable
BEFORE UPDATE ON post_versions
FOR EACH ROW EXECUTE FUNCTION guard_immutable_post_versions();
--> statement-breakpoint
CREATE TRIGGER post_write_receipts_immutable
BEFORE UPDATE ON post_write_receipts
FOR EACH ROW EXECUTE FUNCTION reject_immutable_post_history('Post write receipts are immutable');
