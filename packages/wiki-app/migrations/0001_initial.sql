-- Antora Wiki Database Schema (Cloudflare D1 / SQLite + FTS5 / libSQL compatible)

CREATE TABLE IF NOT EXISTS pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  namespace INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  full_title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  content_model TEXT NOT NULL DEFAULT 'wikitext',
  is_redirect INTEGER NOT NULL DEFAULT 0,
  redirect_target TEXT,
  is_protected INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  latest_rev_id INTEGER,
  rendered_html TEXT NOT NULL DEFAULT '',
  rendered_toc_json TEXT NOT NULL DEFAULT '[]',
  rendered_styles_json TEXT NOT NULL DEFAULT '[]',
  plain_text TEXT NOT NULL DEFAULT '',
  categories_json TEXT NOT NULL DEFAULT '[]',
  antora_refs_json TEXT NOT NULL DEFAULT '[]',
  view_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_pages_ns_slug ON pages(namespace, slug);
CREATE INDEX IF NOT EXISTS idx_pages_updated ON pages(updated_at DESC);

CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id INTEGER NOT NULL,
  parent_rev_id INTEGER,
  content_model TEXT NOT NULL DEFAULT 'wikitext',
  raw_content TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT 'Anonymous',
  author_id INTEGER,
  source_kind TEXT NOT NULL DEFAULT 'human',
  is_minor INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  size_delta INTEGER NOT NULL DEFAULT 0,
  sha1 TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_revisions_page ON revisions(page_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_revisions_created ON revisions(created_at DESC);

CREATE TABLE IF NOT EXISTS pagelinks (
  from_page_id INTEGER NOT NULL,
  target_slug TEXT NOT NULL,
  PRIMARY KEY (from_page_id, target_slug)
);
CREATE INDEX IF NOT EXISTS idx_pagelinks_target ON pagelinks(target_slug);

CREATE TABLE IF NOT EXISTS categorylinks (
  page_id INTEGER NOT NULL,
  category_name TEXT NOT NULL,
  PRIMARY KEY (page_id, category_name)
);
CREATE INDEX IF NOT EXISTS idx_categorylinks_cat ON categorylinks(category_name);

CREATE TABLE IF NOT EXISTS templatelinks (
  from_page_id INTEGER NOT NULL,
  template_title TEXT NOT NULL,
  PRIMARY KEY (from_page_id, template_title)
);
CREATE INDEX IF NOT EXISTS idx_templatelinks_tpl ON templatelinks(template_title);

CREATE TABLE IF NOT EXISTS antora_manifests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  manifest_version TEXT NOT NULL UNIQUE,
  site_title TEXT NOT NULL DEFAULT 'Antora Docs',
  site_url TEXT NOT NULL,
  antora_version TEXT NOT NULL DEFAULT '3.1.x',
  page_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 0,
  ingested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS antora_pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  manifest_id INTEGER NOT NULL,
  coord TEXT NOT NULL,
  component TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  module TEXT NOT NULL DEFAULT 'ROOT',
  page_path TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  headings_json TEXT NOT NULL DEFAULT '[]',
  body_html TEXT NOT NULL DEFAULT '',
  sections_json TEXT NOT NULL DEFAULT '{}',
  plain_text TEXT NOT NULL DEFAULT '',
  UNIQUE(manifest_id, coord)
);
CREATE INDEX IF NOT EXISTS idx_antora_pages_manifest_coord ON antora_pages(manifest_id, coord);
CREATE INDEX IF NOT EXISTS idx_antora_pages_comp ON antora_pages(manifest_id, component);

CREATE TABLE IF NOT EXISTS wiki_antora_refs (
  page_id INTEGER NOT NULL,
  doc_coord TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'link',
  status TEXT NOT NULL DEFAULT 'resolved',
  PRIMARY KEY (page_id, doc_coord, section, kind)
);
CREATE INDEX IF NOT EXISTS idx_wiki_antora_refs_coord ON wiki_antora_refs(doc_coord);

CREATE TABLE IF NOT EXISTS media_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_backend TEXT NOT NULL DEFAULT 'db',
  storage_key TEXT,
  data_base64 TEXT,
  description TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL DEFAULT 'Anonymous',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor',
  auth_provider TEXT NOT NULL DEFAULT 'local',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS api_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'agent',
  created_by TEXT NOT NULL DEFAULT 'admin',
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS wiki_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS backup_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger_kind TEXT NOT NULL,
  target TEXT NOT NULL,
  status TEXT NOT NULL,
  commit_sha TEXT,
  page_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_backup_runs_created ON backup_runs(created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  actor TEXT NOT NULL,
  source_kind TEXT NOT NULL DEFAULT 'human',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS watchlist (
  user_id INTEGER NOT NULL,
  page_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, page_id)
);

-- FTS5 virtual tables for sub-10ms unified search across Wiki and Antora 3 Docs
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
  slug UNINDEXED,
  title,
  namespace UNINDEXED,
  categories,
  body
);

CREATE VIRTUAL TABLE IF NOT EXISTS antora_pages_fts USING fts5(
  coord UNINDEXED,
  title,
  component UNINDEXED,
  url UNINDEXED,
  body
);
