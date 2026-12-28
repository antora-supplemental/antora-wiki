-- Protocol v1.1: Two-layer wiki federation.
-- Layer 1 (permissionless, zero approval): stable page UUID identities, append-only
--   change ledger for Atom/RSS/delta-cursor feeds, WebSub-style HMAC webhooks,
--   and one-way UUID-map subscriptions (including informal Related Wikis footer).
-- Layer 2 (approval-gated): capability scopes on mutual handshakes & peers.
-- Additive sidecar tables keep existing D1/SQLite rows safe without ALTER TABLE UNIQUE.

CREATE TABLE IF NOT EXISTS page_identities (
  page_id INTEGER PRIMARY KEY,
  page_uuid TEXT NOT NULL UNIQUE,
  previous_slugs_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_page_identities_uuid ON page_identities(page_uuid);

CREATE TABLE IF NOT EXISTS entity_change_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_uuid TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  entity_uuid TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL DEFAULT '',
  old_slug TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  model_version TEXT NOT NULL DEFAULT '1.0.0',
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_entity_change_events_type ON entity_change_events(event_type, id DESC);
CREATE INDEX IF NOT EXISTS idx_entity_change_events_entity ON entity_change_events(entity_uuid, id DESC);

CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  callback_url TEXT NOT NULL UNIQUE,
  topics_json TEXT NOT NULL DEFAULT '["uuid-map.changed","page.renamed","page.deleted","core_model.changed"]',
  secret TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_verify',
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_delivered_cursor INTEGER NOT NULL DEFAULT 0,
  last_delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_webhook_subs_status ON webhook_subscriptions(status);

CREATE TABLE IF NOT EXISTS federation_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  base_url TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL UNIQUE,
  listing_kind TEXT NOT NULL DEFAULT 'related',
  show_in_footer INTEGER NOT NULL DEFAULT 0,
  capabilities_json TEXT NOT NULL DEFAULT '["uuid_map_crosslink","public_feed_watch"]',
  uuid_map_url TEXT NOT NULL DEFAULT '',
  changes_url TEXT NOT NULL DEFAULT '',
  feed_url TEXT NOT NULL DEFAULT '',
  webhook_secret TEXT NOT NULL DEFAULT '',
  webhook_registered INTEGER NOT NULL DEFAULT 0,
  last_cursor INTEGER NOT NULL DEFAULT 0,
  last_etag TEXT NOT NULL DEFAULT '',
  remote_model_version TEXT NOT NULL DEFAULT '',
  entry_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS subscribed_uuid_cache (
  subscription_id INTEGER NOT NULL,
  remote_uuid TEXT NOT NULL,
  remote_slug TEXT NOT NULL,
  previous_slugs_json TEXT NOT NULL DEFAULT '[]',
  remote_title TEXT NOT NULL,
  remote_url TEXT NOT NULL,
  entity_kind TEXT NOT NULL DEFAULT '',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY(subscription_id, remote_uuid)
);
CREATE INDEX IF NOT EXISTS idx_sub_uuid_cache_slug ON subscribed_uuid_cache(subscription_id, remote_slug);
CREATE INDEX IF NOT EXISTS idx_sub_uuid_cache_title ON subscribed_uuid_cache(remote_title);

CREATE TABLE IF NOT EXISTS handshake_scopes (
  handshake_id TEXT PRIMARY KEY,
  requested_scopes_json TEXT NOT NULL DEFAULT '["official_partner"]',
  granted_scopes_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS peer_scopes (
  peer_id INTEGER PRIMARY KEY,
  granted_scopes_json TEXT NOT NULL DEFAULT '["official_partner"]'
);

INSERT OR IGNORE INTO wiki_settings (key, value) VALUES ('core_model_version', '1.0.0');
