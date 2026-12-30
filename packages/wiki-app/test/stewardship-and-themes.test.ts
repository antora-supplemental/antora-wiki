import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWikiApp } from "../src/app.js";
import { buildSessionCookie, createSession, hashPassword } from "../src/auth/auth.js";
import { createNodeSqliteAdapter } from "../src/db/node-sqlite.js";
import { WikiRepository } from "../src/db/repository.js";
import { seedWikiDatabase } from "../src/db/seed.js";
import type { WikiEnv } from "../src/env.js";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = existsSync(join(here, "../migrations")) ? resolve(here, "..") : resolve(here, "../..");

async function makeInstance(envOverrides: Partial<WikiEnv>, profile: "antora-supplemental" | "devcentr") {
  const { adapter } = createNodeSqliteAdapter(":memory:");
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0001_initial.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0002_multi_tenant.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0003_graph_provenance_federation.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0004_stewardship_and_oidc.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0005_page_context_metadata.sql"), "utf8"));
  const repo = new WikiRepository(adapter);
  await seedWikiDatabase(repo, profile);
  const env: WikiEnv = {
    WIKI_SITE_NAME: profile === "devcentr" ? "DevCentr Wiki" : "Antora Supplemental Wiki",
    WIKI_PUBLIC_URL: profile === "devcentr" ? "https://wiki.devcentr.org" : "https://wiki.antora-supplemental.org",
    HYBRID_DOCS_URL: profile === "devcentr" ? "https://docs.devcentr.org" : "https://docs.antora-supplemental.org",
    WIKI_THEME_PRESET: profile,
    WIKI_ORG_KEY: profile,
    WIKI_ORG_NAME: profile === "devcentr" ? "DevCentr" : "antora-supplemental",
    WIKI_ORG_URL: profile === "devcentr" ? "https://devcentr.org" : "https://antora-supplemental.org/",
    WIKI_SEED_PROFILE: profile,
    WIKI_API_TOKEN: "test-admin-token",
    ...envOverrides,
  };
  const app = createWikiApp(() => adapter);
  const req = (path: string, init?: RequestInit) => app.fetch(new Request(`${env.WIKI_PUBLIC_URL}${path}`, init), env);
  return { adapter, repo, env, req };
}

test("theme presets and partner-org footer links isolate Antora Supplemental green vs DevCentr teal", async () => {
  const antora = await makeInstance({}, "antora-supplemental");
  const aHtml = await (await antora.req("/wiki/Main_Page")).text();
  assert.ok(aHtml.includes('data-wiki-theme-preset'));
  assert.ok(aHtml.includes("#1b5e20"));
  assert.ok(aHtml.includes("#f3faf5"));
  assert.ok(aHtml.includes("#81c784"));
  // Footer lists partner orgs, never itself
  const aFooter = aHtml.split("<footer")[1] || "";
  assert.ok(aFooter.includes("https://devcentr.org"));
  assert.ok(!aFooter.includes("https://antora-supplemental.org/"));

  const devcentr = await makeInstance({}, "devcentr");
  const dHtml = await (await devcentr.req("/wiki/Main_Page")).text();
  assert.ok(dHtml.includes("#127266"));
  assert.ok(dHtml.includes("#2dd4bf"));
  assert.ok(dHtml.includes("DevCentr Living Reference Wiki"));
  const dFooter = dHtml.split("<footer")[1] || "";
  assert.ok(dFooter.includes("https://antora-supplemental.org/"));
  assert.ok(!dFooter.includes("https://devcentr.org"));
});

test("Special:Settings shows 4-tier edit policy and unconfigured backup_repo notice", async () => {
  const { req } = await makeInstance({}, "antora-supplemental");
  const html = await (await req("/wiki/Special:Settings")).text();
  assert.ok(html.includes('value="members-only"'));
  assert.ok(html.includes('value="moderated-community"'));
  assert.ok(html.includes('value="github-authenticated"'));
  assert.ok(html.includes('value="open"'));
  assert.ok(html.includes("Unconfigured (empty):"));
  assert.ok(html.includes("placeholder text is an example only"));
});

test("moderated-community queues community edits into Special:PendingChanges and approves live", async () => {
  const { adapter, repo, req } = await makeInstance({}, "devcentr");
  await repo.updateSettings({ edit_policy: "moderated-community" }, "admin");

  const pw = await hashPassword("PassWord123!");
  const commIns = await adapter.execute(
    "INSERT INTO users (username, email, password_hash, role, auth_provider) VALUES (?, ?, ?, 'community', 'oidc')",
    ["ext_contrib", "ext@example.test", pw]
  );
  const commSess = await createSession(adapter, commIns.lastInsertRowid);
  const commCookie = buildSessionCookie(commSess, true).split(";")[0];

  // Community user edits -> HTTP 202 queued
  const putRes = await req("/api/v1/pages/Community_Note", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: commCookie },
    body: JSON.stringify({ content: "== Tip ==\nUse strict UTF-8.", summary: "Add tip" }),
  });
  assert.equal(putRes.status, 202);
  const putJson = (await putRes.json()) as any;
  assert.equal(putJson.queued, true);
  assert.ok(putJson.pendingEditId > 0);

  // Page is NOT live yet
  assert.equal((await req("/wiki/Community_Note")).status, 404);

  // Appears in Special:PendingChanges
  const queueHtml = await (await req("/wiki/Special:PendingChanges")).text();
  assert.ok(queueHtml.includes("Community Note"));
  assert.ok(queueHtml.includes("ext_contrib"));

  // Admin approves
  const adminIns = await adapter.execute(
    "INSERT INTO users (username, email, password_hash, role, auth_provider) VALUES (?, ?, ?, 'admin', 'local')",
    ["ryan", "ryan@example.test", pw]
  );
  const adminSess = await createSession(adapter, adminIns.lastInsertRowid);
  const adminCookie = buildSessionCookie(adminSess, true).split(";")[0];

  const approveRes = await req(`/special/pending/${putJson.pendingEditId}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: adminCookie },
    body: "note=Looks+great",
  });
  assert.equal(approveRes.status, 302);

  // Now live!
  const liveRes = await req("/wiki/Community_Note");
  assert.equal(liveRes.status, 200);
  assert.ok((await liveRes.text()).includes("Use strict UTF-8."));
});
