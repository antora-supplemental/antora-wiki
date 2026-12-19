= Environment Variables Registry

Names only. Never store real secret values in Git, documentation, or `.env.example`.

[cols="1,1,1,3",options="header"]
|===
| Variable | Scope | Required | Purpose

| `WIKI_SITE_NAME` | Runtime / Build | No | Site display name shown in the Vector header and Hybrid top bar.
| `WIKI_PUBLIC_URL` | Runtime | No | Canonical public origin for `/sitemap.xml`, JSON-LD, and OIDC callbacks.
| `HYBRID_DOCS_URL` | Runtime | No | Linked Antora 3 docs site URL shown in the shared Hybrid switcher.
| `SESSION_SECRET` | Secret | Yes (prod) | HMAC key for signing session cookies and reset tokens.
| `WIKI_API_TOKEN` | Secret | No | Bootstrap Bearer API token for remote CLI/agent automation (`antora-wiki`, Antora `syncOnPublish`).
| `ADMIN_BOOTSTRAP_USERNAME` | Runtime | No | Initial admin username if bootstrapping via script/env.
| `ADMIN_BOOTSTRAP_PASSWORD` | Secret | No | Initial admin password if bootstrapping via script/env.
| `OIDC_ISSUER` | Runtime | No | OIDC issuer URL (e.g., `https://login.devcentr.org`).
| `OIDC_CLIENT_ID` | Runtime | No | OIDC relying-party client identifier.
| `OIDC_CLIENT_SECRET` | Secret | No | OIDC relying-party client secret.
| `GITHUB_BACKUP_TOKEN` | Secret | No | GitHub PAT or App token (`contents: write`) for scheduled/manual atomic Git backups.
| `GITHUB_BACKUP_REPO` | Runtime | No | Target backup repository (`owner/repo`). Configurable in `Special:Settings`.
| `GITHUB_BACKUP_BRANCH` | Runtime | No | Target backup branch (default `main`). Configurable in `Special:Settings`.
| `S3_ENDPOINT` | Runtime | No | Backblaze B2 or S3-compatible endpoint URL.
| `S3_BUCKET` | Runtime | No | Bucket name for uploaded wiki media files.
| `S3_REGION` | Runtime | No | S3 region string (e.g., `us-west-004`).
| `S3_ACCESS_KEY_ID` | Secret | No | S3 / B2 application key ID.
| `S3_SECRET_ACCESS_KEY` | Secret | No | S3 / B2 application secret key.
| `S3_PUBLIC_BASE_URL` | Runtime | No | Optional CDN/public base URL for served media objects.
| `MAIL_API_KEY` | Secret | No | Optional outbound transactional email API key for password reset emails.
| `MAIL_FROM` | Runtime | No | Sender address for outbound password reset emails.
| `TURSO_DATABASE_URL` | Runtime (Netlify) | No | libSQL/Turso database URL when deploying via `deploy/netlify/`.
| `TURSO_AUTH_TOKEN` | Secret (Netlify) | No | libSQL/Turso auth token when deploying via `deploy/netlify/`.
| `ANTORA_WIKI_URL` | CLI / Antora build | No | Target wiki base URL for `antora-wiki` CLI and `wiki-bridge` extension.
| `ANTORA_WIKI_TOKEN` | CLI / Antora CI Secret | No | Bearer token used by `antora-wiki` CLI and Antora `syncOnPublish`.
|===
