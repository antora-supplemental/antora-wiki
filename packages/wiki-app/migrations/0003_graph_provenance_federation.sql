-- Knowledge graph, multi-slice projections, build-scoped claim provenance,
-- contributor badges, wiki-to-wiki federation v1, and zero-DNS admin inbox.
-- Additive and backward-compatible with 0001_initial.sql and 0002_multi_tenant.sql.

CREATE TABLE IF NOT EXISTS graph_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_key TEXT NOT NULL UNIQUE,
  page_id INTEGER,
  entity_kind TEXT NOT NULL DEFAULT 'concept',
  display_name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  entry_point_tier INTEGER NOT NULL DEFAULT 0,
  slice_tags_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_kind ON graph_nodes(entity_kind);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_tier ON graph_nodes(entry_point_tier DESC);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_page ON graph_nodes(page_id);

CREATE TABLE IF NOT EXISTS graph_edges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_node_id INTEGER NOT NULL,
  to_node_id INTEGER NOT NULL,
  edge_type TEXT NOT NULL,
  root_eligible INTEGER NOT NULL DEFAULT 1,
  directionality TEXT NOT NULL DEFAULT 'directed',
  label TEXT NOT NULL DEFAULT '',
  weight INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(from_node_id, to_node_id, edge_type)
);
CREATE INDEX IF NOT EXISTS idx_graph_edges_from ON graph_edges(from_node_id, edge_type);
CREATE INDEX IF NOT EXISTS idx_graph_edges_to ON graph_edges(to_node_id, edge_type);
CREATE INDEX IF NOT EXISTS idx_graph_edges_type ON graph_edges(edge_type);

CREATE TABLE IF NOT EXISTS slice_definitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  edge_types_json TEXT NOT NULL DEFAULT '[]',
  root_kinds_json TEXT NOT NULL DEFAULT '[]',
  include_contextual INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO slice_definitions (slug, name, description, edge_types_json, root_kinds_json, include_contextual, sort_order)
VALUES
  ('abstraction', 'Abstraction Slice', 'Conceptual hierarchy mapping high-level OS and platform abstractions down to concrete implementations.', '["contains","implements","aliases","documents"]', '["abstraction","concept"]', 0, 1),
  ('implementation', 'Implementation Slice', 'Concrete subsystem, registry, policy, cloud, and interop containment hierarchy.', '["contains","configured_by","implements"]', '["subsystem","cloud_service","interop_app"]', 0, 2),
  ('dependency', 'Dependency Lens', 'Explicit global lens including contextual dependency and conflict edges hidden from default trees.', '["depends_on","conflicts_with","configured_by","supersedes"]', '["subsystem","abstraction","cloud_service","interop_app"]', 1, 3),
  ('sources', 'Source Catalog', 'Reverse-engineering repositories, specifications, and official references mapped to topics.', '["documents","observed_in","aliases"]', '["source_repo","concept"]', 0, 4);

CREATE TABLE IF NOT EXISTS user_badges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  author_name TEXT NOT NULL,
  badge_kind TEXT NOT NULL DEFAULT 'community',
  badge_label TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  reputation_score INTEGER NOT NULL DEFAULT 0,
  verified_by TEXT NOT NULL DEFAULT '',
  verified_at TEXT,
  UNIQUE(author_name, badge_kind)
);
CREATE INDEX IF NOT EXISTS idx_user_badges_author ON user_badges(author_name);

CREATE TABLE IF NOT EXISTS claim_provenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id INTEGER,
  node_id INTEGER,
  claim_summary TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  scope_label TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'observed',
  reproducible_snippet TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT 'Anonymous',
  author_tier TEXT NOT NULL DEFAULT 'community',
  observed_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_claim_prov_page ON claim_provenance(page_id);
CREATE INDEX IF NOT EXISTS idx_claim_prov_node ON claim_provenance(node_id);
CREATE INDEX IF NOT EXISTS idx_claim_prov_scope ON claim_provenance(scope_key);

CREATE TABLE IF NOT EXISTS federated_peers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  base_url TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  shared_secret_hash TEXT NOT NULL DEFAULT '',
  outbound_token TEXT NOT NULL DEFAULT '',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  last_synced_at TEXT,
  page_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS federation_handshakes (
  id TEXT PRIMARY KEY,
  direction TEXT NOT NULL,
  peer_url TEXT NOT NULL,
  peer_name TEXT NOT NULL,
  proposed_prefix TEXT NOT NULL,
  callback_url TEXT NOT NULL DEFAULT '',
  challenge_nonce TEXT NOT NULL,
  requester_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  reviewed_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_fed_handshakes_status ON federation_handshakes(status, created_at DESC);

CREATE TABLE IF NOT EXISTS federated_slug_cache (
  peer_id INTEGER NOT NULL,
  remote_slug TEXT NOT NULL,
  remote_title TEXT NOT NULL,
  remote_url TEXT NOT NULL,
  entity_kind TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY(peer_id, remote_slug)
);
CREATE INDEX IF NOT EXISTS idx_fed_slug_cache_title ON federated_slug_cache(remote_title);

CREATE TABLE IF NOT EXISTS admin_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_url TEXT NOT NULL DEFAULT '',
  delivery_channel TEXT NOT NULL DEFAULT 'inbox',
  delivery_status TEXT NOT NULL DEFAULT 'stored',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_notif_created ON admin_notifications(created_at DESC);
