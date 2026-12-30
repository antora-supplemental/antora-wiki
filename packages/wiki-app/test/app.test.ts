import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWikiApp } from "../src/app.js";
import { consumePasswordResetToken, createPasswordResetToken, createSession, hashPassword, verifyPassword } from "../src/auth/auth.js";
import { createNodeSqliteAdapter } from "../src/db/node-sqlite.js";
import { WikiRepository } from "../src/db/repository.js";
import { seedWikiDatabase } from "../src/db/seed.js";
import type { WikiEnv } from "../src/env.js";
import { buildBackupSnapshot, isScheduledBackupDue } from "../src/services/git-backup.js";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = existsSync(join(here, "../migrations")) ? resolve(here, "..") : resolve(here, "../..");

async function makeTestApp() {
  const { adapter } = createNodeSqliteAdapter(":memory:");
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0001_initial.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0002_multi_tenant.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0003_graph_provenance_federation.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0004_stewardship_and_oidc.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0005_page_context_metadata.sql"), "utf8"));
  const repo = new WikiRepository(adapter);
  await seedWikiDatabase(repo);
  const env: WikiEnv = {
    WIKI_SITE_NAME: "Test Hybrid Wiki",
    WIKI_PUBLIC_URL: "https://wiki.test",
    HYBRID_DOCS_URL: "https://docs.test",
    WIKI_API_TOKEN: "test-agent-token",
  };
  const app = createWikiApp(() => adapter);
  const req = (path: string, init?: RequestInit) => app.fetch(new Request(`https://wiki.test${path}`, init), env);
  return { adapter, repo, app, env, req };
}

test("seed, SSR Main_Page, sitemap, robots, and healthz work end-to-end", async () => {
  const { req } = await makeTestApp();
  const hz = await req("/healthz");
  assert.equal(hz.status, 200);
  const hzJson = (await hz.json()) as any;
  assert.equal(hzJson.ok, true);
  assert.ok(hzJson.stats.templates >= 25);

  const main = await req("/wiki/Main_Page");
  assert.equal(main.status, 200);
  const html = await main.text();
  assert.ok(html.includes("application/ld+json"));
  assert.ok(html.includes("Antora 3 Extensions Matrix"));
  assert.ok(html.includes("devcentr.org"));

  const sm = await req("/sitemap.xml");
  assert.equal(sm.status, 200);
  assert.ok((await sm.text()).includes("<loc>https://wiki.test/wiki/Main_Page</loc>"));

  const rb = await req("/robots.txt");
  assert.equal(rb.status, 200);
  assert.ok((await rb.text()).includes("Sitemap: https://wiki.test/sitemap.xml"));
});

test("REST API enforces auth, supports CRUD, optimistic lock, move+redirect, and delete", async () => {
  const { req } = await makeTestApp();

  const unauth = await req("/api/v1/pages/Agent_Test", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "nope" }),
  });
  assert.equal(unauth.status, 401);

  const authHeaders = { "Content-Type": "application/json", Authorization: "Bearer test-agent-token" };
  const put1 = await req("/api/v1/pages/Agent_Test", {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ content: "== Hello ==\nInitial", summary: "Create test page" }),
  });
  assert.equal(put1.status, 200);
  const rev1 = (await put1.json()) as any;

  // Conflicting stale baseRevId -> 409
  const put2 = await req("/api/v1/pages/Agent_Test", {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ content: "v2", baseRevId: rev1.revId }),
  });
  assert.equal(put2.status, 200);
  const conflict = await req("/api/v1/pages/Agent_Test", {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ content: "stale", baseRevId: rev1.revId }),
  });
  assert.equal(conflict.status, 409);

  // Move with redirect
  const mv = await req("/api/v1/pages/Agent_Test/move", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ to: "Agent_Moved", leaveRedirect: true }),
  });
  assert.equal(mv.status, 200);

  const rd = await req("/w/redirect?slug=Agent_Test");
  assert.equal(rd.status, 302);
  assert.equal(rd.headers.get("location"), "/wiki/Agent_Moved");

  const del = await req("/api/v1/pages/Agent_Moved", { method: "DELETE", headers: authHeaders });
  assert.equal(del.status, 200);
});

test("Antora manifest ingest powers unified FTS5 search, fragment transclusion, and drift queue", async () => {
  const { req } = await makeTestApp();
  const authHeaders = { "Content-Type": "application/json", Authorization: "Bearer test-agent-token" };

  const ingest = await req("/api/v1/antora/ingest", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      manifestVersion: "sha256:test-v1",
      siteTitle: "Demo Antora Docs",
      siteUrl: "https://docs.test",
      antoraVersion: "3.1.14",
      pages: [
        {
          coord: "1.0@wiki-demo:ROOT:architecture.adoc",
          component: "wiki-demo",
          version: "1.0",
          module: "ROOT",
          pagePath: "architecture.adoc",
          title: "Hybrid Architecture Spec",
          url: "https://docs.test/wiki-demo/architecture/",
          bodyHtml: "<p>Full architecture body with sticky table guidance.</p>",
          sections: { "two-turn-contract": "<p>Real transcluded two-turn contract fragment from Antora 3!</p>" },
          plainText: "Hybrid Architecture Spec two-turn contract manifest exchange",
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  // Verify transcluded Antora fragment immediately renders without manual page re-save
  const archPage = await req("/wiki/DevCentr:Antora_Hybrid_Architecture");
  assert.equal(archPage.status, 200);
  const archHtml = await archPage.text();
  assert.ok(archHtml.includes("Real transcluded two-turn contract fragment from Antora 3!"));

  // Unified search finds BOTH wiki and docs
  const search = await req("/api/v1/search?q=architecture");
  const sJson = (await search.json()) as any;
  assert.ok(sJson.wiki.length > 0);
  assert.ok(sJson.docs.length > 0);

  // MediaWiki Action API works
  const mw = await req("/w/api.php?action=query&meta=siteinfo&format=json");
  const mwJson = (await mw.json()) as any;
  assert.equal(mwJson.query.general.sitename, "Test Hybrid Wiki");
});

test("password reset revokes old sessions and backup scheduling computes correctly", async () => {
  const { adapter, repo } = await makeTestApp();
  const pwHash = await hashPassword("OldPassword123!");
  const ins = await adapter.execute(
    "INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
    ["ryan", "ryan@example.test", pwHash]
  );
  await createSession(adapter, ins.lastInsertRowid);
  const { token } = await createPasswordResetToken(adapter, "ryan@example.test");
  assert.ok(token);

  const ok = await consumePasswordResetToken(adapter, token!, "NewPassword456!");
  assert.equal(ok, true);

  // Second reuse must fail
  assert.equal(await consumePasswordResetToken(adapter, token!, "AnotherPass789!"), false);

  // Old sessions revoked
  const sessCount = await adapter.first<{ c: number }>("SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?", [ins.lastInsertRowid]);
  assert.equal(Number(sessCount?.c ?? 0), 0);

  // New password verifies
  const user = await adapter.first<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [ins.lastInsertRowid]);
  assert.equal(await verifyPassword("NewPassword456!", user!.password_hash), true);

  // Backup snapshot & schedule math
  const snap = await buildBackupSnapshot(repo);
  assert.ok(snap.files.length >= 25);
  assert.equal(isScheduledBackupDue("off", ""), false);
  assert.equal(isScheduledBackupDue("daily", ""), true);
  assert.equal(isScheduledBackupDue("daily", new Date().toISOString()), false);
  assert.equal(isScheduledBackupDue("weekly", new Date(Date.now() - 8 * 86400_000).toISOString()), true);
});

test("page-context metadata round-trips via API, preserves origAuthor, indexes keywords in FTS5, and suppresses Main_Page lead", async () => {
  const { req } = await makeTestApp();
  const authHeaders = { "Content-Type": "application/json", Authorization: "Bearer test-agent-token" };

  const put1 = await req("/api/v1/pages/Meta_Test_Page", {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({
      content: "::: warning [title=\"Heads up\"]\nUse structured metadata.\n:::",
      contentModel: "centrmark",
      summary: "Initial CentrMark page",
      harness: "antigravity",
      model: "gemini-3.5",
      metadata: {
        description: "Metadata parity smoke test",
        audience: "Platform engineers",
        usageContext: "When verifying wiki metadata",
        status: "living",
        diataxis: "reference",
        docType: "spec",
        keywords: ["metadata-parity", "centrmark-test"],
        canonicalDocsUrl: "https://docs.test/meta/",
        origAuthor: { name: "Ryan Johnson", harness: "antigravity", model: "gemini-3.5" },
      },
    }),
  });
  assert.equal(put1.status, 200);

  // Second edit attempts to overwrite origAuthor -> must stay immutable
  const put2 = await req("/api/v1/pages/Meta_Test_Page", {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({
      content: "::: warning [title=\"Heads up\"]\nUpdated body.\n:::",
      contentModel: "centrmark",
      harness: "cursor",
      model: "claude-4.5",
      metadata: {
        origAuthor: { name: "Other Person" },
      },
    }),
  });
  assert.equal(put2.status, 200);

  const got = (await (await req("/api/v1/pages/Meta_Test_Page")).json()) as any;
  assert.equal(got.contentModel, "centrmark");
  assert.equal(got.metadata.audience, "Platform engineers");
  assert.equal(got.metadata.usageContext, "When verifying wiki metadata");
  assert.equal(got.metadata.origAuthor.name, "Ryan Johnson");
  assert.equal(got.metadata.origAuthor.harness, "antigravity");
  assert.equal(got.latestAuthor.harness, "cursor");
  assert.equal(got.latestAuthor.model, "claude-4.5");

  // SSR HTML renders orientation lead, history-linked byline, keyword pills, Dublin Core meta, and JSON-LD
  const html = await (await req("/wiki/Meta_Test_Page")).text();
  assert.ok(html.includes("mw-page-context-lead"));
  assert.ok(html.includes("Audience role"));
  assert.ok(html.includes("Platform engineers"));
  assert.ok(html.includes("harness cursor, agent claude-4.5"));
  assert.ok(html.includes('?action=history'));
  assert.ok(html.includes("mw-keyword-pill"));
  assert.ok(html.includes('name="dcterms.audience"'));
  assert.ok(html.includes('name="dcterms.creator"'));
  assert.ok(html.includes('"@type":"Audience"'));
  assert.ok(html.includes("cmk-admonition-warning"));

  // Main_Page suppresses orientation lead
  const mainHtml = await (await req("/wiki/Main_Page")).text();
  assert.ok(!mainHtml.includes("mw-page-context-lead"));

  // Keyword hits via FTS5 search
  const search = (await (await req("/api/v1/search?q=metadata-parity")).json()) as any;
  assert.ok(search.wiki.some((w: any) => w.slug === "Meta_Test_Page"));

  // Editor shows mismatch warning when opening centrmark page on wikitext-default site
  const editMismatchHtml = await (await req("/wiki/Meta_Test_Page?action=edit")).text();
  assert.ok(editMismatchHtml.includes('id="mw-format-mismatch-warning"'));
  assert.ok(!editMismatchHtml.includes('id="mw-format-mismatch-warning" class="mw-message-box mw-message-box-warning mw-format-mismatch-warning" role="alert" hidden'));
  assert.ok(editMismatchHtml.includes('value="centrmark"'));

  // Editor hides mismatch warning on a new page (adopts default wikitext)
  const editNewHtml = await (await req("/wiki/Brand_New_Page?action=edit")).text();
  assert.ok(editNewHtml.includes('id="mw-format-mismatch-warning" class="mw-message-box mw-message-box-warning mw-format-mismatch-warning" role="alert" hidden'));
});
