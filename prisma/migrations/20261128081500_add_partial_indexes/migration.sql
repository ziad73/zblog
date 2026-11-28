-- Partial indexes keep soft-deleted rows out of the hot read path.

CREATE INDEX IF NOT EXISTS idx_posts_visible
  ON posts (created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_comments_visible_post
  ON comments (post_id, created_at ASC, id ASC)
  WHERE deleted_at IS NULL;
