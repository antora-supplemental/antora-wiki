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
import { FederationService } from "../src/services/federation.js";
import { GraphRepository } from "../src/services/graph.js";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = existsSync(join(here, "../migrations")) ? resolve(here, "..") : resolve(here, "../..");

async function makeInstance(opts: { url: string; siteName: string; adminToken: string; webhookUrl?: string; fetchImpl?: typeof fetch }) {
  const { adapter } = createNodeSqliteAdapter(":memory:");
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0001_initial.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0002_multi_tenant.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0003_graph_provenance_federation.sql"), "utf8"));
  const repo = new WikiRepository(adapter);
  await seedWikiDatabase(repo);
  const env: WikiEnv = {
    WIKI_SITE_NAME: opts.siteName,
    WIKI_PUBLIC_URL: opts.url,
    WIKI_API_TOKEN: opts.adminToken,
    ADMIN_WEBHOOK_URL: opts.webhookUrl,
  };
  const app = createWikiApp(() => adapter, { fetchImpl: opts.fetchImpl });
  return { adapter, repo, env, app, graphRepo: new GraphRepository(adapter), fed: new FederationService(adapter) };
}

test("knowledge graph slices hide contextual edges from root trees while ego-graph exposes all edges", async () => {
  const { app, env } = await makeInstance({
    url: "https://mswiki.example.org",
    siteName: "MSWiki Test",
    adminToken: "admin-tok",
  });
  const headers = { Authorization: "Bearer admin-tok", "Content-Type": "application/json" };

  const upsert = async (node: Record<string, unknown>) => {
    const r = await app.fetch(new Request("https://mswiki.example.org/api/v1/graph/nodes", { method: "POST", headers, body: JSON.stringify(node) }), env);
    assert.equal(r.status, 201);
  };
  const link = async (edge: Record<string, unknown>) => {
    const r = await app.fetch(new Request("https://mswiki.example.org/api/v1/graph/edges", { method: "POST", headers, body: JSON.stringify(edge) }), env);
    assert.equal(r.status, 201);
  };

  await upsert({ nodeKey: "abs:servicing", entityKind: "abstraction", displayName: "Atomic OS Servicing", entryPointTier: 1 });
  await upsert({ nodeKey: "sub:windows", entityKind: "subsystem", displayName: "Windows OS", entryPointTier: 1 });
  await upsert({ nodeKey: "impl:winsxs", entityKind: "implementation", displayName: "WinSxS", entryPointTier: 0 });
  await upsert({ nodeKey: "impl:cbs", entityKind: "implementation", displayName: "CBS / TiWorker", entryPointTier: 0 });

  await link({ fromNodeKey: "abs:servicing", toNodeKey: "impl:winsxs", edgeType: "implements", rootEligible: true });
  await link({ fromNodeKey: "sub:windows", toNodeKey: "impl:winsxs", edgeType: "contains", rootEligible: true });
  await link({ fromNodeKey: "impl:winsxs", toNodeKey: "impl:cbs", edgeType: "depends_on", rootEligible: false, label: "serviced by" });

  // Abstraction slice exposes abs:servicing -> impl:winsxs, hides contextual depends_on
  const absRes = await app.fetch(new Request("https://mswiki.example.org/api/v1/graph/slice/abstraction"), env);
  assert.equal(absRes.status, 200);
  const absBody = (await absRes.json()) as any;
  assert.equal(absBody.roots.length, 1);
  assert.equal(absBody.roots[0].node.node_key, "abs:servicing");
  assert.equal(absBody.roots[0].children[0].node.node_key, "impl:winsxs");
  assert.ok(absBody.hiddenContextualEdgeCount >= 1);

  // Implementation slice exposes sub:windows -> impl:winsxs
  const implRes = await app.fetch(new Request("https://mswiki.example.org/api/v1/graph/slice/implementation"), env);
  const implBody = (await implRes.json()) as any;
  assert.equal(implBody.roots.length, 1);
  assert.equal(implBody.roots[0].node.node_key, "sub:windows");

  // Ego-graph centered on impl:winsxs radiates BOTH inbound tree edges and contextual depends_on edge
  const egoRes = await app.fetch(new Request("https://mswiki.example.org/api/v1/graph/ego/impl%3Awinsxs"), env);
  assert.equal(egoRes.status, 200);
  const egoBody = (await egoRes.json()) as any;
  assert.equal(egoBody.focus.node_key, "impl:winsxs");
  assert.equal(egoBody.inbound.length, 2);
  assert.equal(egoBody.outbound.length, 1);
  assert.equal(egoBody.outbound[0].edge_type, "depends_on");
  assert.equal(egoBody.outbound[0].root_eligible, false);
});

test("build-scoped claim provenance and contributor badges CRUD", async () => {
  const { app, env } = await makeInstance({
    url: "https://mswiki.example.org",
    siteName: "MSWiki Test",
    adminToken: "admin-tok",
  });
  const headers = { Authorization: "Bearer admin-tok", "Content-Type": "application/json" };

  const bRes = await app.fetch(
    new Request("https://mswiki.example.org/api/v1/provenance/badges", {
      method: "POST",
      headers,
      body: JSON.stringify({
        authorName: "thebookisclosed",
        badgeKind: "recognized_expert",
        badgeLabel: "Recognized Reverse Engineer",
        organization: "ViVe Project",
        reputationScore: 950,
      }),
    }),
    env
  );
  assert.equal(bRes.status, 201);

  const cRes = await app.fetch(
    new Request("https://mswiki.example.org/api/v1/provenance/claims", {
      method: "POST",
      headers,
      body: JSON.stringify({
        claimSummary: "DISM AnalyzeComponentStore reports reclaimable WinSxS bytes accurately.",
        scopeKey: "win11-26100.2894",
        scopeLabel: "Windows 11 24H2 (26100.2894)",
        verificationStatus: "verified",
        reproducibleSnippet: "dism /Online /Cleanup-Image /AnalyzeComponentStore",
        authorTier: "recognized_expert",
      }),
    }),
    env
  );
  assert.equal(cRes.status, 201);

  const listClaims = (await (await app.fetch(new Request("https://mswiki.example.org/api/v1/provenance/claims?scopeKey=win11-26100.2894"), env)).json()) as any;
  assert.equal(listClaims.claims.length, 1);
  assert.equal(listClaims.claims[0].verification_status, "verified");
});

test("two-instance mutual federation handshake with zero-DNS webhook notifier and slug sync", async () => {
  const webhookEvents: any[] = [];
  let peerA: Awaited<ReturnType<typeof makeInstance>>;
  let peerB: Awaited<ReturnType<typeof makeInstance>>;

  const routerFetch: typeof fetch = async (input, init) => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (urlStr.startsWith("https://hooks.local/")) {
      webhookEvents.push(JSON.parse(String(init?.body || "{}")));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    const req = new Request(urlStr, init);
    if (urlStr.startsWith("https://alpha.wiki.test")) return peerA.app.fetch(req, peerA.env);
    if (urlStr.startsWith("https://beta.wiki.test")) return peerB.app.fetch(req, peerB.env);
    throw new Error(`Unexpected fetch URL: ${urlStr}`);
  };

  peerA = await makeInstance({ url: "https://alpha.wiki.test", siteName: "MSWiki", adminToken: "tok-a", fetchImpl: routerFetch });
  peerB = await makeInstance({ url: "https://beta.wiki.test", siteName: "Antora Wiki", adminToken: "tok-b", webhookUrl: "https://hooks.local/notify", fetchImpl: routerFetch });

  // Verify well-known descriptor on Beta
  const disc = (await (await peerB.app.fetch(new Request("https://beta.wiki.test/.well-known/wiki-federation.json"), peerB.env)).json()) as any;
  assert.equal(disc.protocolVersion, "1.0");
  assert.equal(disc.instanceName, "Antora Wiki");

  // Alpha initiates outbound handshake to Beta
  const outRes = await peerA.app.fetch(
    new Request("https://alpha.wiki.test/api/v1/federation/handshake/outbound", {
      method: "POST",
      headers: { Authorization: "Bearer tok-a", "Content-Type": "application/json" },
      body: JSON.stringify({
        targetPeerUrl: "https://beta.wiki.test",
        localPrefix: "mswiki",
        proposedPrefixForTarget: "antora",
        note: "Cross-link Windows and Antora references",
      }),
    }),
    peerA.env
  );
  assert.equal(outRes.status, 201);
  const outBody = (await outRes.json()) as any;
  const hsId = outBody.handshake.id;

  // Beta webhook notifier fired and actionUrl has no unauthenticated approve token
  assert.equal(webhookEvents.length, 1);
  assert.ok(webhookEvents[0].actionUrl.includes("/wiki/Special:Federation?handshake="));
  assert.ok(!webhookEvents[0].actionUrl.includes("approveToken"));

  // Unauthenticated approve MUST fail
  const unauthApprove = await peerB.app.fetch(
    new Request(`https://beta.wiki.test/api/v1/federation/handshake/${hsId}/approve`, { method: "POST" }),
    peerB.env
  );
  assert.equal(unauthApprove.status, 403);

  // Beta admin approves -> callback activates Alpha
  const approveRes = await peerB.app.fetch(
    new Request(`https://beta.wiki.test/api/v1/federation/handshake/${hsId}/approve`, {
      method: "POST",
      headers: { Authorization: "Bearer tok-b", "Content-Type": "application/json" },
      body: JSON.stringify({ localPrefix: "antora" }),
    }),
    peerB.env
  );
  assert.equal(approveRes.status, 200);
  const approveBody = (await approveRes.json()) as any;
  assert.equal(approveBody.callbackStatus, "delivered");

  // Alpha syncs Beta manifest and resolves interwiki link
  const syncRes = await peerA.app.fetch(
    new Request("https://alpha.wiki.test/api/v1/federation/peers/antora/sync", {
      method: "POST",
      headers: { Authorization: "Bearer tok-a" },
    }),
    peerA.env
  );
  assert.equal(syncRes.status, 200);
  const syncBody = (await syncRes.json()) as any;
  assert.ok(syncBody.syncedCount >= 1);

  const resolved = await peerA.fed.resolveInterwikiLink("antora", "Main_Page");
  assert.equal(resolved.found, true);
  assert.equal(resolved.drifted, false);
  assert.ok(resolved.remoteUrl.startsWith("https://beta.wiki.test/wiki/"));

  const missing = await peerA.fed.resolveInterwikiLink("antora", "Does_Not_Exist_XYZ");
  assert.equal(missing.found, false);
  assert.equal(missing.drifted, true);
});
