import { serve } from "@hono/node-server";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createWikiApp } from "./app.js";
import { createNodeSqliteAdapter } from "./db/node-sqlite.js";
import { WikiRepository } from "./db/repository.js";
import { seedWikiDatabase } from "./db/seed.js";
import type { WikiEnv } from "./env.js";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = existsSync(join(here, "../migrations")) ? resolve(here, "..") : resolve(here, "../..");
const dataDir = process.env.WIKI_DATA_DIR || join(appRoot, ".local-data");
mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.WIKI_DB_PATH || join(dataDir, "antora-wiki.sqlite");

const { adapter } = createNodeSqliteAdapter(dbPath);
const schemaSql = readFileSync(join(appRoot, "migrations/0001_initial.sql"), "utf8");
await adapter.execSchema(schemaSql);
const multiTenantSqlPath = join(appRoot, "migrations/0002_multi_tenant.sql");
if (existsSync(multiTenantSqlPath)) {
  await adapter.execSchema(readFileSync(multiTenantSqlPath, "utf8"));
}
const graphFedSqlPath = join(appRoot, "migrations/0003_graph_provenance_federation.sql");
if (existsSync(graphFedSqlPath)) {
  await adapter.execSchema(readFileSync(graphFedSqlPath, "utf8"));
}
const openSubSqlPath = join(appRoot, "migrations/0004_open_subscriptions_and_feeds.sql");
if (existsSync(openSubSqlPath)) {
  await adapter.execSchema(readFileSync(openSubSqlPath, "utf8"));
}

const repo = new WikiRepository(adapter);
const seeded = await seedWikiDatabase(repo);
if (seeded.seededPages > 0 || seeded.seededTemplates > 0) {
  console.log(`[antora-wiki] Seeded ${seeded.seededTemplates} templates and ${seeded.seededPages} pages.`);
}

const MIME: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

const app = createWikiApp(() => adapter);

const env: WikiEnv = {
  WIKI_SITE_NAME: process.env.WIKI_SITE_NAME,
  WIKI_PUBLIC_URL: process.env.WIKI_PUBLIC_URL || `http://127.0.0.1:${process.env.PORT || 4321}`,
  HYBRID_DOCS_URL: process.env.HYBRID_DOCS_URL || "https://docs.antora-supplemental.org",
  WIKI_API_TOKEN: process.env.WIKI_API_TOKEN,
  GITHUB_BACKUP_TOKEN: process.env.GITHUB_BACKUP_TOKEN,
  GITHUB_BACKUP_REPO: process.env.GITHUB_BACKUP_REPO,
  GITHUB_BACKUP_BRANCH: process.env.GITHUB_BACKUP_BRANCH,
  ADMIN_NOTIFY_EMAIL: process.env.ADMIN_NOTIFY_EMAIL,
  ADMIN_WEBHOOK_URL: process.env.ADMIN_WEBHOOK_URL,
  FEDERATION_NOTIFY_RELAY_URL: process.env.FEDERATION_NOTIFY_RELAY_URL,
  FEDERATION_NOTIFY_RELAY_TOKEN: process.env.FEDERATION_NOTIFY_RELAY_TOKEN,
  SMTP_URL: process.env.SMTP_URL,
  MAIL_API_KEY: process.env.MAIL_API_KEY,
  MAIL_FROM: process.env.MAIL_FROM,
};

const port = Number(process.env.PORT || 4321);
const pubRoot = join(appRoot, "public");

serve(
  {
    port,
    hostname: "127.0.0.1",
    fetch: async (req) => {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/assets/")) {
        const candidate = resolve(pubRoot, "." + url.pathname);
        if (candidate.startsWith(pubRoot) && existsSync(candidate)) {
          const data = readFileSync(candidate);
          return new Response(data, {
            status: 200,
            headers: {
              "Content-Type": MIME[extname(candidate)] || "application/octet-stream",
              "Cache-Control": "public, max-age=300",
            },
          });
        }
        return new Response("Not found", { status: 404 });
      }
      return app.fetch(req, env);
    },
  },
  () => {
    console.log(`[antora-wiki] Live local wiki listening at http://127.0.0.1:${port}/wiki/Main_Page`);
  }
);
