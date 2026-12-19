// Netlify Functions adapter backed by Turso/libSQL (@libsql/client)
import type { Config } from "@netlify/functions";
import { createClient } from "@libsql/client";
import { createWikiApp } from "../../src/app.js";
import { createLibSqlAdapter } from "../../src/db/adapter.js";

const app = createWikiApp(() => {
  const url = Netlify.env.get("TURSO_DATABASE_URL");
  if (!url) throw new Error("TURSO_DATABASE_URL is required");
  return createLibSqlAdapter(createClient({ url, authToken: Netlify.env.get("TURSO_AUTH_TOKEN") }));
});

export default async (req: Request) => {
  return app.fetch(req, {
    WIKI_SITE_NAME: Netlify.env.get("WIKI_SITE_NAME"),
    WIKI_PUBLIC_URL: Netlify.env.get("WIKI_PUBLIC_URL"),
    HYBRID_DOCS_URL: Netlify.env.get("HYBRID_DOCS_URL"),
    WIKI_API_TOKEN: Netlify.env.get("WIKI_API_TOKEN"),
    GITHUB_BACKUP_TOKEN: Netlify.env.get("GITHUB_BACKUP_TOKEN"),
    GITHUB_BACKUP_REPO: Netlify.env.get("GITHUB_BACKUP_REPO"),
    GITHUB_BACKUP_BRANCH: Netlify.env.get("GITHUB_BACKUP_BRANCH"),
  });
};

export const config: Config = {
  path: ["/", "/wiki/*", "/api/*", "/w/*", "/files/*", "/sitemap.xml", "/robots.txt", "/healthz", "/special/*"],
};
