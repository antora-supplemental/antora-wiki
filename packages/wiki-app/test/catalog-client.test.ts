import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWikiApp } from "../src/app.js";
import { createNodeSqliteAdapter } from "../src/db/node-sqlite.js";
import { WikiRepository } from "../src/db/repository.js";
import { seedWikiDatabase } from "../src/db/seed.js";
import type { WikiEnv } from "../src/env.js";
import { fetchWikiCatalog, installDeclarativeArtifact } from "../src/services/catalog-client.js";
import { TenantRepository } from "../src/services/tenant.js";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = existsSync(join(here, "../migrations")) ? resolve(here, "..") : resolve(here, "../..");

async function makeCatalogApp() {
  const { adapter } = createNodeSqliteAdapter(":memory:");
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0001_initial.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0002_multi_tenant.sql"), "utf8"));
  const repo = new WikiRepository(adapter);
  await seedWikiDatabase(repo);
  const tenantRepo = new TenantRepository(adapter);
  const env: WikiEnv = {
    WIKI_SITE_NAME: "Test Wiki",
    WIKI_PUBLIC_URL: "https://wiki.test",
    HYBRID_DOCS_URL: "https://docs.test",
    WIKI_API_TOKEN: "test-admin-token",
  };
  const app = createWikiApp(() => adapter);
  return { adapter, app, env, repo, tenantRepo };
}

test("fetchWikiCatalog parses 200 snapshots, filters to wiki targets, and handles 304 ETag", async () => {
  const seenHeaders: Array<HeadersInit | undefined> = [];
  const fakeFetch: typeof fetch = async (_url, init) => {
    seenHeaders.push(init?.headers);
    const reqEtag = new Headers(init?.headers).get("If-None-Match");
    if (reqEtag === '"rev-abc"') {
      return new Response(null, { status: 304, headers: { ETag: '"rev-abc"' } });
    }
    return new Response(
      JSON.stringify({
        schema: "catalog-envelope/1",
        revision: "rev-abc",
        items: [
          {
            id: "antora/design-system",
            name: "@antora-supplemental/design-system",
            title: "Design System",
            summary: "KDL design system",
            ecosystem: "antora",
            kind: "design-system",
            version: "0.1.0",
            repo: "https://github.com/antora-supplemental/antora-ui-chassis",
            homepage: "https://registry.example/ds",
            tags: ["design-system"],
            previews: [],
            targets: ["antora", "wiki"],
            updatedAt: "2026-12-28T00:00:00Z",
          },
          {
            id: "antora/build-only",
            name: "@antora-supplemental/build-only",
            title: "Build Only",
            summary: "Antora build extension",
            ecosystem: "antora",
            kind: "antora-extension",
            version: "1.0.0",
            repo: "https://github.com/antora-supplemental/build-only",
            homepage: "https://registry.example/bo",
            tags: [],
            previews: [],
            targets: ["antora"],
            updatedAt: "2026-12-28T00:00:00Z",
          },
        ],
      }),
      { status: 200, headers: { ETag: '"rev-abc"', "Content-Type": "application/json" } }
    );
  };

  const first = await fetchWikiCatalog("https://registry.test/api/catalog/v1/snapshot?target=wiki", {
    fetchFn: fakeFetch,
  });
  assert.equal(first.notModified, false);
  assert.equal(first.etag, '"rev-abc"');
  assert.equal(first.revision, "rev-abc");
  assert.deepEqual(
    first.items.map((i) => i.id),
    ["antora/design-system"]
  );

  const second = await fetchWikiCatalog("https://registry.test/api/catalog/v1/snapshot?target=wiki", {
    etag: '"rev-abc"',
    fetchFn: fakeFetch,
  });
  assert.equal(second.notModified, true);
  assert.equal(second.items.length, 0);
  assert.equal(new Headers(seenHeaders[1]).get("If-None-Match"), '"rev-abc"');
});

test("installDeclarativeArtifact installs design-system CSS and Template:* packs", async () => {
  const { repo, tenantRepo } = await makeCatalogApp();
  await tenantRepo.registerTenant({
    slug: "acme",
    display_name: "Acme Wiki",
    custom_hostname: "wiki.acme.test",
  });

  const dsKdl = `
design-system version=1 {
  meta { name "Acme" }
  scheme "light" { accent "#0d6efd"; canvas "#ffffff" }
  scheme "dark" { accent "#6ea8fe"; canvas "#0d1117" }
}
`;
  const dsRes = await installDeclarativeArtifact({
    kind: "design-system",
    designSystemUrl: "https://acme.test/.well-known/design-system.kdl",
    tenantSlug: "acme",
    tenantRepo,
    wikiRepo: repo,
    actor: "admin",
    fetchFn: async () => new Response(dsKdl, { status: 200 }),
  });
  assert.equal(dsRes.ok, true);
  assert.ok((dsRes.designSystemCssBytes ?? 0) > 20);
  const updated = await tenantRepo.getTenantBySlug("acme");
  assert.ok(updated?.design_system_css_cache.includes("--hybrid-accent: #0d6efd;"));

  const tplRes = await installDeclarativeArtifact({
    kind: "wiki-template-pack",
    templates: [{ name: "Status_Badge", content: "<span class=\"badge\">{{{1|OK}}}</span>" }],
    tenantSlug: "acme",
    tenantRepo,
    wikiRepo: repo,
    actor: "admin",
  });
  assert.deepEqual(tplRes.installedTemplates, ["Template:Status_Badge"]);
  const saved = await repo.getPageByTitle("Template:Status_Badge");
  assert.ok(saved);
  assert.equal(saved?.latestRevision?.raw_content, '<span class="badge">{{{1|OK}}}</span>');
});

test("POST /api/v1/tenants/:slug/extensions/install rejects executable plugin kinds with 400", async () => {
  const { app, env, tenantRepo } = await makeCatalogApp();
  await tenantRepo.registerTenant({ slug: "acme", display_name: "Acme Wiki" });
  const headers = {
    Authorization: "Bearer test-admin-token",
    "Content-Type": "application/json",
  };

  for (const kind of ["antora-extension", "server-plugin", "script"]) {
    const res = await app.fetch(
      new Request("https://wiki.test/api/v1/tenants/acme/extensions/install", {
        method: "POST",
        headers,
        body: JSON.stringify({ kind }),
      }),
      env
    );
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /declarative artifacts/i);
    assert.match(body.error, /self-host/i);
  }
});
