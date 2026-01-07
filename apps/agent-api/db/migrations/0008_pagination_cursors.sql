-- Cursor tokens for externally-opaque cursor pagination.
-- These are short-lived and are safe to delete/expire.

CREATE TABLE IF NOT EXISTS pagination_cursors (
  token TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at_utc TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pagination_cursors_expires_at_utc
  ON pagination_cursors (expires_at_utc);

