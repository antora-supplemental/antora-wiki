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
import { compileHybridDesignSystemCss, parseDesignSystemSpec } from "../src/services/design-system.js";
import { buildDomainConnectApplyUrl, buildOnboardingPlan } from "../src/services/domain-connect.js";
import { resolveTenantFromRequest, TenantRepository } from "../src/services/tenant.js";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = existsSync(join(here, "../migrations")) ? resolve(here, "..") : resolve(here, "../..");

async function makeMultiTenantApp() {
  const { adapter } = createNodeSqliteAdapter(":memory:");
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0001_initial.sql"), "utf8"));
  await adapter.execSchema(readFileSync(join(appRoot, "migrations/0002_multi_tenant.sql"), "utf8"));
  const repo = new WikiRepository(adapter);
  await seedWikiDatabase(repo);
  const env: WikiEnv = {
    WIKI_SITE_NAME: "",
    WIKI_PUBLIC_URL: "https://wiki.antora-supplemental.org",
    HYBRID_DOCS_URL: "https://docs.antora-supplemental.org",
    WIKI_API_TOKEN: "test-admin-token",
  };
  const app = createWikiApp(() => adapter);
  return { adapter, app, env, tenantRepo: new TenantRepository(adapter) };
}

test("tenant registration, public vs private listing, and request resolution", async () => {
  const { app, env, tenantRepo } = await makeMultiTenantApp();
  const authHeaders = {
    Authorization: "Bearer test-admin-token",
    "Content-Type": "application/json",
  };

  // Register public subdomain tenant
  const pubRes = await app.fetch(
    new Request("https://wiki.antora-supplemental.org/api/v1/tenants", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        slug: "devcentr",
        display_name: "DevCentr Wiki",
        owner_org: "dev-centr",
        visibility: "public",
        routing_mode: "subdomain",
        custom_hostname: "wiki.devcentr.org",
        docs_url: "https://docs.devcentr.org",
        skip_dns_discovery: true,
      }),
    }),
    env
  );
  assert.equal(pubRes.status, 201);
  const pubBody = (await pubRes.json()) as any;
  assert.equal(pubBody.tenant.slug, "devcentr");
  assert.equal(pubBody.onboarding.tier3_manual_dns.records[0].type, "CNAME");

  // Register private subpath tenant
  const privRes = await app.fetch(
    new Request("https://wiki.antora-supplemental.org/api/v1/tenants", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        slug: "devcentr-team",
        display_name: "DevCentr Team Wiki",
        owner_org: "dev-centr",
        visibility: "private",
        routing_mode: "subpath",
        custom_hostname: "team.devcentr.org",
        base_path: "/wiki",
        skip_dns_discovery: true,
      }),
    }),
    env
  );
  assert.equal(privRes.status, 201);
  const privBody = (await privRes.json()) as any;
  assert.equal(privBody.onboarding.subpath_edge_router.protocolStatus, "no-cross-provider-standard");
  assert.ok(privBody.onboarding.subpath_edge_router.workerSnippet.includes("X-Wiki-Tenant"));

  // Unauthenticated listing hides private tenants
  const anonList = (await (await app.fetch(new Request("https://wiki.antora-supplemental.org/api/v1/tenants"), env)).json()) as any;
  const anonSlugs = anonList.tenants.map((t: any) => t.slug);
  assert.ok(anonSlugs.includes("devcentr"));
  assert.ok(!anonSlugs.includes("devcentr-team"));

  // Admin listing includes private tenants
  const adminList = (
    await (
      await app.fetch(
        new Request("https://wiki.antora-supplemental.org/api/v1/tenants", { headers: authHeaders }),
        env
      )
    ).json()
  ) as any;
  assert.ok(adminList.tenants.some((t: any) => t.slug === "devcentr-team"));

  // Resolution by Host header
  const byHost = await resolveTenantFromRequest(new Request("https://wiki.devcentr.org/wiki/Main_Page"), tenantRepo);
  assert.equal(byHost.tenant.slug, "devcentr");
  assert.equal(byHost.matchedBy, "host");

  // Resolution by X-Wiki-Tenant header + X-Forwarded-Prefix
  const byHeader = await resolveTenantFromRequest(
    new Request("https://wiki.antora-supplemental.org/wiki/Main_Page", {
      headers: { "X-Wiki-Tenant": "devcentr-team", "X-Forwarded-Prefix": "/wiki" },
    }),
    tenantRepo
  );
  assert.equal(byHeader.tenant.slug, "devcentr-team");
  assert.equal(byHeader.basePath, "/wiki");
  assert.equal(byHeader.matchedBy, "x-wiki-tenant");
});

test("Domain Connect synchronous apply URL and 3-tier onboarding plan", () => {
  const applyUrl = buildDomainConnectApplyUrl({
    urlSyncUX: "https://dash.cloudflare.com/domainconnect",
    domain: "devcentr.org",
    host: "wiki",
    target: "wiki.antora-supplemental.org",
    verifyToken: "antora-wiki-verify=abc123",
  });
  assert.ok(applyUrl.startsWith("https://dash.cloudflare.com/domainconnect/v2/domainTemplates/providers/devcentr.org/services/antora-wiki/apply?"));
  assert.ok(applyUrl.includes("host=wiki"));
  assert.ok(applyUrl.includes("target=wiki.antora-supplemental.org"));

  const plan = buildOnboardingPlan({
    domain: "devcentr.org",
    subdomain: "wiki",
    routingMode: "subdomain",
    tenantSlug: "devcentr",
    targetHost: "wiki.antora-supplemental.org",
    verifyToken: "antora-wiki-verify=abc123",
    discovery: {
      supported: true,
      apexDomain: "devcentr.org",
      urlSyncUX: "https://dash.cloudflare.com/domainconnect",
      providerName: "Cloudflare",
    },
  });
  assert.equal(plan.tier1_domain_connect.available, true);
  assert.equal(plan.tier1_domain_connect.providerName, "Cloudflare");
  assert.ok(plan.tier1_domain_connect.applyUrl?.includes("domain=devcentr.org"));
});

test("design-system.kdl compiles to --hybrid-* CSS and injects into tenant SSR layout", async () => {
  const kdl = `
design-system version=1 {
  meta { name "DevCentr" }
  typography { sans "Space Grotesk Variable"; mono "Source Code Pro" }
  shape { radius-md "0.25rem" }
  scheme "light" { accent "#127266"; canvas "#f0f4f8" }
  scheme "dark" { accent "#2dd4bf"; canvas "#090d11" }
}
`;
  const spec = parseDesignSystemSpec(kdl, "kdl");
  const css = compileHybridDesignSystemCss(spec);
  assert.match(css, /--hybrid-accent:\s*#127266;/);
  assert.match(css, /html\.dark-theme \{[\s\S]*--hybrid-accent:\s*#2dd4bf;/);
  assert.throws(
    () => parseDesignSystemSpec(`design-system version=1 { scheme "light" { accent "red</style><script>" } }`, "kdl"),
    /Unsafe CSS value/
  );

  const { app, env, tenantRepo } = await makeMultiTenantApp();
  await tenantRepo.registerTenant({
    slug: "branded",
    display_name: "Branded Wiki",
    custom_hostname: "wiki.branded.test",
  });
  await tenantRepo.updateTenantDesignSystem("branded", css);

  const html = await (
    await app.fetch(new Request("https://wiki.branded.test/wiki/Main_Page"), env)
  ).text();
  assert.ok(html.includes("<style data-tenant-design-system>"));
  assert.ok(html.includes("--hybrid-accent: #127266;"));
});
