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
