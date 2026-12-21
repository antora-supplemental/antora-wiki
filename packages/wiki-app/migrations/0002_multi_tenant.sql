-- Multi-tenant registry, Domain Connect onboarding state, and design-system.kdl CSS cache.
-- Backward-compatible with existing single-tenant deployments via the seeded 'default' tenant.

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  owner_org TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public',
  routing_mode TEXT NOT NULL DEFAULT 'subdomain',
  custom_hostname TEXT UNIQUE,
  base_path TEXT NOT NULL DEFAULT '',
  docs_url TEXT NOT NULL DEFAULT '',
  design_system_url TEXT NOT NULL DEFAULT '',
  design_system_css_cache TEXT NOT NULL DEFAULT '',
  design_system_fetched_at TEXT,
  dns_provider TEXT NOT NULL DEFAULT '',
  dns_status TEXT NOT NULL DEFAULT 'pending',
  dns_verification_token TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_tenants_hostname ON tenants(custom_hostname);
CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants(slug);

INSERT OR IGNORE INTO tenants (id, slug, display_name, visibility, routing_mode, dns_status)
VALUES ('default', 'default', 'Default Wiki', 'public', 'subdomain', 'active');
