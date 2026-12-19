export interface WikiEnv {
  WIKI_SITE_NAME?: string;
  WIKI_PUBLIC_URL?: string;
  HYBRID_DOCS_URL?: string;
  SESSION_SECRET?: string;
  WIKI_API_TOKEN?: string;
  ADMIN_BOOTSTRAP_USERNAME?: string;
  ADMIN_BOOTSTRAP_PASSWORD?: string;
  OIDC_ISSUER?: string;
  OIDC_CLIENT_ID?: string;
  OIDC_CLIENT_SECRET?: string;
  GITHUB_BACKUP_TOKEN?: string;
  GITHUB_BACKUP_REPO?: string;
  GITHUB_BACKUP_BRANCH?: string;
  S3_ENDPOINT?: string;
  S3_BUCKET?: string;
  S3_REGION?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  S3_PUBLIC_BASE_URL?: string;
  MAIL_API_KEY?: string;
  MAIL_FROM?: string;
  DB?: D1Database;
  ASSETS?: Fetcher;
}
