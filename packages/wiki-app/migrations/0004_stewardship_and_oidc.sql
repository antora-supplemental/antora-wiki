-- Additive migration: Wikipedia FlaggedRevs-style Pending Changes queue and OIDC PKCE state store.
-- Strictly non-destructive: preserves all existing users, sessions, pages, and settings.

CREATE TABLE IF NOT EXISTS pending_edits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page_slug TEXT NOT NULL,
  full_title TEXT NOT NULL,
  content_model TEXT NOT NULL DEFAULT 'wikitext',
  proposed_content TEXT NOT NULL,
  base_rev_id INTEGER,
  summary TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL,
  author_id INTEGER,
  author_provider TEXT NOT NULL DEFAULT 'local',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_pending_edits_status ON pending_edits(status, created_at DESC);

CREATE TABLE IF NOT EXISTS oidc_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  return_to TEXT NOT NULL DEFAULT '/wiki/Main_Page',
  expires_at TEXT NOT NULL
);
