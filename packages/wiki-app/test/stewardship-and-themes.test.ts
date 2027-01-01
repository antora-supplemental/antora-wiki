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
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0004_open_subscriptions_and_feeds.sql"), "utf8"));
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

  // DevCentr canonical Orbital Core brand mark & favicon
  assert.ok(dHtml.includes('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />'));
  assert.ok(dHtml.includes("M104.13 27.87"));
  assert.ok(!dHtml.includes('polygon points="12 2.5'));

  const dFav = await devcentr.req("/favicon.svg");
  assert.equal(dFav.status, 200);
  assert.ok((dFav.headers.get("content-type") || "").startsWith("image/svg+xml"));
  const dFavBody = await dFav.text();
  assert.ok(dFavBody.includes("DevCentr"));
  assert.ok(dFavBody.includes("M104.13 27.87"));

  const dFavIco = await devcentr.req("/favicon.ico");
  assert.equal(dFavIco.status, 302);
  assert.equal(dFavIco.headers.get("location"), "/favicon.svg");

  const aFav = await antora.req("/favicon.svg");
  assert.equal(aFav.status, 200);
  assert.ok((aFav.headers.get("content-type") || "").startsWith("image/svg+xml"));
  assert.ok((await aFav.text()).includes("antora-supplemental"));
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

test("dual-skin Modern default, ?ui= override, org-specific hero, and Special:Settings default_ui_skin persistence", async () => {
  const dc = await makeInstance({}, "devcentr");
  const dcModern = await (await dc.req("/wiki/Main_Page")).text();
  assert.ok(dcModern.includes('data-ui-skin="modern"'));
  assert.ok(dcModern.includes('data-default-ui-skin="modern"'));
  assert.ok(dcModern.includes('data-theme-preset="devcentr"'));
  assert.ok(dcModern.includes("wiki-ui-switcher"));
  assert.ok(dcModern.includes('data-ui-skin-btn="modern"'));
  assert.ok(dcModern.includes('data-ui-skin-btn="classic"'));
  assert.ok(dcModern.includes("wiki-modern.css"));
  assert.ok(dcModern.includes("wiki-modern-hero"));
  assert.ok(dcModern.includes("DEVCENTR LIVING REFERENCE"));
  assert.ok(dcModern.includes("Developer references, continuously updated."));

  const dcClassicQs = await (await dc.req("/wiki/Main_Page?ui=classic")).text();
  assert.ok(dcClassicQs.includes('data-ui-skin="classic"'));
  assert.ok(dcClassicQs.includes('data-ui-skin-btn="classic" aria-pressed="true"'));

  const as = await makeInstance({}, "antora-supplemental");
  const asModern = await (await as.req("/wiki/Main_Page")).text();
  assert.ok(asModern.includes('data-theme-preset="antora-supplemental"'));
  assert.ok(asModern.includes("ANTORA SUPPLEMENTAL WIKI"));
  assert.ok(asModern.includes("Antora 3 extensions and reference, mapped."));

  const asClassicQs = await (await as.req("/wiki/Main_Page?skin=classic")).text();
  assert.ok(asClassicQs.includes('data-ui-skin="classic"'));

  // Special:Settings exposes default_ui_skin and persists changes
  const settingsHtml = await (await dc.req("/wiki/Special:Settings")).text();
  assert.ok(settingsHtml.includes('name="default_ui_skin"'));
  const pw = await hashPassword("PassWord123!");
  const adminIns = await dc.adapter.execute(
    "INSERT INTO users (username, email, password_hash, role, auth_provider) VALUES (?, ?, ?, 'admin', 'local')",
    ["ryan", "ryan@example.test", pw]
  );
  const adminSess = await createSession(dc.adapter, adminIns.lastInsertRowid);
  const adminCookie = buildSessionCookie(adminSess, true).split(";")[0];

  const saveRes = await dc.req("/special/settings", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: adminCookie },
    body: "site_name=DevCentr+Wiki&docs_base_url=https%3A%2F%2Fdocs.devcentr.org&sticky_tables_default=on&default_ui_skin=classic&default_content_model=wikitext&edit_policy=members-only&backup_schedule=daily&backup_repo=&backup_branch=main&backup_path_prefix=wiki-backup",
  });
  assert.equal(saveRes.status, 302);

  const afterClassic = await (await dc.req("/wiki/Main_Page")).text();
  assert.ok(afterClassic.includes('data-default-ui-skin="classic"'));
  assert.ok(afterClassic.includes('data-ui-skin="classic"'));

  const overrideModern = await (await dc.req("/wiki/Main_Page?ui=modern")).text();
  assert.ok(overrideModern.includes('data-ui-skin="modern"'));

  // Mobile 2-line topbar wrapping & collapse hooks
  assert.ok(dcModern.includes('class="hybrid-brand-title"'));
  assert.ok(dcModern.includes('class="hybrid-icon-btn hybrid-action-settings"'));
  assert.ok(dcModern.includes('class="hybrid-action-auth"'));
  assert.ok(dcModern.includes('class="wiki-prefs-mobile-actions"'));

  const shellCss = readFileSync(join(appRoot, "public/assets/shell/css/hybrid-shell.css"), "utf8");
  assert.ok(shellCss.includes("@media (max-width: 960px)"));
  assert.ok(shellCss.includes("@media (max-width: 680px)"));
  assert.ok(shellCss.includes("flex-wrap: wrap"));

  // Popover radio groups must not collide with right-rail radio groups
  assert.ok(dcModern.includes('name="mw-ui-skin-pop"'));
  assert.ok(dcModern.includes('name="mw-font-size-pop"'));
  assert.ok(dcModern.includes('name="mw-content-width-pop"'));
  assert.ok(dcModern.includes('name="mw-theme-pop"'));
  assert.ok(dcModern.includes('name="mw-ui-skin"'));
  assert.ok(dcModern.includes('name="mw-font-size"'));

  const vectorCss = readFileSync(join(appRoot, "public/assets/shell/css/mediawiki-vector2022.css"), "utf8");
  assert.ok(vectorCss.includes("overflow-x: auto"));
  assert.ok(vectorCss.includes(".vector-menu-tabs + .vector-menu-tabs"));

  const shellJs = readFileSync(join(appRoot, "public/assets/shell/js/hybrid-shell.js"), "utf8");
  assert.ok(shellJs.includes("mw-ui-skin-pop"));
  assert.ok(shellJs.includes("syncRadioGroup"));

  // Round 1 & Round 2 mobile critique regression assertions
  assert.ok(shellCss.includes(".hybrid-topbar-inner::before"));
  assert.equal((shellCss.match(/\.skip-link \{/g) || []).length, 1);
  assert.ok(shellCss.includes("html.dark-theme .hybrid-icon-btn:hover,\nhtml.skin-theme-clientpref-night .hybrid-icon-btn:hover") || shellCss.includes("html.dark-theme .hybrid-icon-btn:hover,\r\nhtml.skin-theme-clientpref-night .hybrid-icon-btn:hover"));
  assert.ok(shellCss.includes("color-scheme: light;"));
  assert.ok(vectorCss.includes(".mw-form-grid-2"));
  assert.ok(vectorCss.includes(".mw-body a:not(.hybrid-btn)"));
  assert.ok(vectorCss.includes("table-layout: fixed;"));
  const modernCss = readFileSync(join(appRoot, "public/assets/shell/css/wiki-modern.css"), "utf8");
  assert.ok(!/html\[data-ui-skin="modern"\] \.wikitable \{[^}]*overflow:\s*hidden/.test(modernCss));
  assert.ok(shellCss.includes("flex: 1 1 0%;"));
  assert.ok(modernCss.includes("position: static;"));
  // At 1180px Classic hides the sidebar. Modern must drop the 14.5rem first track
  // or the article is squeezed into that empty column.
  const modern1180Start = modernCss.lastIndexOf("@media (max-width: 1180px)");
  assert.ok(modern1180Start >= 0, "modern CSS missing 1180px media query");
  const modern1180 = modernCss.slice(modern1180Start, modern1180Start + 900);
  assert.ok(modern1180.includes("html[data-ui-skin=\"modern\"] .mw-page-container-inner"));
  assert.ok(modern1180.includes("grid-template-columns: minmax(0, 1fr);"));
  assert.ok(settingsHtml.includes('class="mw-form-grid-2"'));
  assert.ok(!settingsHtml.includes("grid-template-columns:1fr 1fr"));
  assert.ok(dcModern.includes('class="skip-link"'));
  assert.ok(dcModern.includes("icon-moon"));

  // Mobile slide-out TOC & Explore drawer hooks
  assert.ok(dcModern.includes('id="hybrid-sidebar-toggle"'));
  assert.ok(dcModern.includes('aria-controls="mw-sidebar-drawer"'));
  assert.ok(dcModern.includes('id="mw-sidebar-drawer"'));
  assert.ok(dcModern.includes('id="mw-sidebar-close"'));
  assert.ok(dcModern.includes('id="mw-sidebar-backdrop"'));
  assert.ok(shellCss.includes(".hybrid-sidebar-toggle"));
  assert.ok(shellCss.includes(".mw-sidebar-backdrop"));
  assert.ok(vectorCss.includes(".vector-column-start.is-drawer-open"));
  assert.ok(modernCss.includes('body.is-main-page .vector-column-start.is-drawer-open'));
  assert.ok(shellJs.includes("initSidebarDrawer"));

  // Server-side .mw-table-wrap wrappers on Special pages (works before JS / without JS)
  for (const sp of [
    "/wiki/Special:RecentChanges",
    "/wiki/Special:AllPages",
    "/wiki/Special:Settings",
    "/wiki/Special:AntoraBridge",
    "/wiki/Special:ApiSandbox",
    "/wiki/Special:Federation",
    "/wiki/Special:Version",
  ]) {
    const spHtml = await (await dc.req(sp)).text();
    assert.ok(spHtml.includes('<div class="mw-table-wrap"><table class="wikitable'), `${sp} missing server-side .mw-table-wrap`);
    assert.ok(!/(?<!<div class="mw-table-wrap">)<table class="wikitable/.test(spHtml), `${sp} has unwrapped wikitable`);
  }

  // Editor modal Tab / Shift+Tab focus trap
  const editHtml = await (await dc.req("/wiki/Main_Page?action=edit")).text();
  assert.ok(editHtml.includes("e.key === 'Tab'"));
  assert.ok(editHtml.includes("e.shiftKey"));
  assert.ok(editHtml.includes("modal.querySelectorAll("));

  // Freshly seeded Main_Page infoboxes render cleanly without trailing }} or raw [https://...] links
  for (const [label, html] of [
    ["antora-supplemental", asModern],
    ["devcentr", dcModern],
  ] as const) {
    assert.ok(html.includes('<table class="infobox">'), `${label} missing infobox`);
    assert.ok(!html.includes("Wiki}}"), `${label} has trailing }} in infobox`);
    assert.ok(!html.includes("[https://wiki."), `${label} has raw external link syntax in infobox`);
    assert.ok(html.includes('<a class="external" href="https://wiki.'), `${label} missing rendered infobox link`);
  }
});
