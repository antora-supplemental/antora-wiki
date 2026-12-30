= Environment Variables Registry

Names only. Never store real secret values in Git, documentation, or `.env.example`.

[cols="1,1,1,3",options="header"]
|===
| Variable | Scope | Required | Purpose

| `WIKI_SITE_NAME` | Runtime / Build | No | Site display name shown in the Vector header and Hybrid top bar.
| `WIKI_PUBLIC_URL` | Runtime | No | Canonical public origin for `/sitemap.xml`, JSON-LD, and OIDC callbacks.
| `HYBRID_DOCS_URL` | Runtime | No | Linked Antora 3 docs site URL shown in the shared Hybrid switcher.
| `WIKI_CATALOG_URL` | Runtime | No | Read-only shared catalog snapshot URL (default `https://registry.antora-supplemental.org/api/catalog/v1/snapshot?target=wiki`).
| `WIKI_THEME_PRESET` | Runtime | No | Built-in visual palette preset (`antora-supplemental` botanical leaf green or `devcentr` slate & teal).
| `WIKI_DEFAULT_UI_SKIN` | Runtime | No | Default wiki interface skin (`modern` or `classic` Vector 2022; defaults to `modern`). Visitors can toggle anytime via the top-bar switcher or `?ui=modern|classic`.
| `WIKI_ORG_KEY` | Runtime | No | Org identifier controlling partner-org footer links (`antora-supplemental` or `devcentr`).
| `WIKI_ORG_NAME` | Runtime | No | Organization name emitted in Schema.org JSON-LD.
| `WIKI_ORG_URL` | Runtime | No | Organization canonical URL emitted in Schema.org JSON-LD.
| `WIKI_SEED_PROFILE` | Runtime | No | Seed content profile (`antora-supplemental` or `devcentr`).
| `SESSION_SECRET` | Secret | Yes (prod) | HMAC key for signing session cookies and reset tokens.
| `WIKI_API_TOKEN` | Secret | No | Bootstrap Bearer API token for remote CLI/agent automation (`antora-wiki`, Antora `syncOnPublish`).
| `ADMIN_BOOTSTRAP_USERNAME` | Runtime | No | Initial admin username if bootstrapping via script/env.
| `ADMIN_BOOTSTRAP_PASSWORD` | Secret | No | Initial admin password if bootstrapping via script/env.
| `OIDC_ISSUER` | Runtime | No | OIDC issuer URL (e.g., `https://login.devcentr.org`).
| `OIDC_CLIENT_ID` | Runtime | No | OIDC relying-party client identifier.
| `OIDC_CLIENT_SECRET` | Secret | No | OIDC relying-party client secret.
| `OIDC_REQUIRED_GROUP` | Runtime | No | Optional OIDC `groups` claim value granting direct `editor` access (e.g., `github:github.com:antora-supplemental`). Non-matching OIDC users receive `community` role.
| `GITHUB_BACKUP_TOKEN` | Secret | No | GitHub PAT or App token (`contents: write`) for scheduled/manual atomic Git backups.
| `GITHUB_BACKUP_REPO` | Runtime | No | Target backup repository (`owner/repo`). Configurable in `Special:Settings`.
| `GITHUB_BACKUP_BRANCH` | Runtime | No | Target backup branch (default `main`). Configurable in `Special:Settings`.
| `S3_ENDPOINT` | Runtime | No | Backblaze B2 or S3-compatible endpoint URL.
| `S3_BUCKET` | Runtime | No | Bucket name for uploaded wiki media files.
| `S3_REGION` | Runtime | No | S3 region string (e.g., `us-west-004`).
| `S3_ACCESS_KEY_ID` | Secret | No | S3 / B2 application key ID.
| `S3_SECRET_ACCESS_KEY` | Secret | No | S3 / B2 application secret key.
| `S3_PUBLIC_BASE_URL` | Runtime | No | Optional CDN/public base URL for served media objects.
| `MAIL_API_KEY` | Secret | No | Optional outbound transactional email API key for password reset and Tier-2 admin notifications.
| `MAIL_FROM` | Runtime | No | Sender address for outbound transactional emails.
| `ADMIN_NOTIFY_EMAIL` | Runtime | No | Admin email address for federation handshake notifications (Tier 1 relay / Tier 2 domain mail).
| `ADMIN_WEBHOOK_URL` | Secret | No | Optional Tier-0 zero-DNS webhook endpoint (ntfy.sh, Discord, Slack, or local `gent-mail` bridge).
| `FEDERATION_NOTIFY_RELAY_URL` | Runtime | No | Optional Tier-1 zero-DNS hosted email relay URL for admin notifications.
| `FEDERATION_NOTIFY_RELAY_TOKEN` | Secret | No | Optional bearer token for `FEDERATION_NOTIFY_RELAY_URL`.
| `SMTP_URL` | Secret | No | Optional personal SMTP-587 connection URI for Node server deployments (no DNS records required).
| `TURSO_DATABASE_URL` | Runtime (Netlify) | No | libSQL/Turso database URL when deploying via `deploy/netlify/`.
| `TURSO_AUTH_TOKEN` | Secret (Netlify) | No | libSQL/Turso auth token when deploying via `deploy/netlify/`.
| `ANTORA_WIKI_URL` | CLI / Antora build | No | Target wiki base URL for `antora-wiki` CLI and `wiki-bridge` extension.
| `ANTORA_WIKI_TOKEN` | CLI / Antora CI Secret | No | Bearer token used by `antora-wiki` CLI and Antora `syncOnPublish`.
|===
