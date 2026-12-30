import { Hono } from "hono";
import {
  computeDiff,
  escapeHtml,
  extractSection,
  formatAuthorCredit,
  parseAuthorCredit,
  parseKeywords,
  parseTitle,
  renderDiffTable,
  slugToHref,
  type ContentModel,
  type PageContextMetadata,
} from "@antora-supplemental/wikitext-engine";
import {
  buildSessionCookie,
  canEdit,
  canReviewPending,
  clearSessionCookie,
  consumePasswordResetToken,
  createApiToken,
  createPasswordResetToken,
  createSession,
  getEditAccess,
  hashPassword,
  isAdmin,
  resolveAuth,
  verifyPassword,
} from "./auth/auth.js";
import { completeOidcCallback, startOidcLogin } from "./auth/oidc.js";
import type { DbAdapter } from "./db/adapter.js";
import { extractPageMetadataFromRow, WikiRepository, type AntoraManifestInput } from "./db/repository.js";
import { seedWikiDatabase } from "./db/seed.js";
import type { WikiEnv } from "./env.js";
import { buildBackupSnapshot, runGitHubBackup } from "./services/git-backup.js";
import {
  DEFAULT_WIKI_CATALOG_URL,
  fetchWikiCatalog,
  installDeclarativeArtifact,
  type TemplatePackEntry,
} from "./services/catalog-client.js";
import { fetchAndCompileDesignSystem } from "./services/design-system.js";
import { buildOnboardingPlan, discoverDomainConnect } from "./services/domain-connect.js";
import { renderAtomFeed, renderRssFeed } from "./services/feeds.js";
import {
  APPROVAL_CAPABILITIES,
  FederationService,
  PERMISSIONLESS_CAPABILITIES,
} from "./services/federation.js";
import { GraphRepository } from "./services/graph.js";
import { AdminNotifier } from "./services/notifier.js";
import { loadMediaFile, storeMediaFile } from "./services/storage.js";
import { resolveTenantFromRequest, TenantRepository } from "./services/tenant.js";
import { getFaviconSvg, getPartnerOrgLinks, getThemePresetCss, getThemePresetKey } from "./services/theme-presets.js";
import { renderArticleBody, renderMissingPage } from "./views/article.js";
import { renderEditorBody } from "./views/editor.js";
import { renderDiffBody, renderHistoryBody } from "./views/history.js";
import { renderLayout } from "./views/layout.js";
import {
  renderAllPages,
  renderAntoraBridge,
  renderApiSandbox,
  renderCategories,
  renderFederationPage,
  renderGraphPage,
  renderLoginPage,
  renderPendingChangesPage,
  renderRecentChanges,
  renderSettingsPage,
  renderUnifiedSearch,
} from "./views/special.js";

export function createWikiApp(getDb: (env: WikiEnv) => DbAdapter, opts?: { fetchImpl?: typeof fetch }) {
  const app = new Hono<{ Bindings: WikiEnv }>();
  const externalFetch = opts?.fetchImpl ?? fetch;

  const getPublicUrl = (c: { req: { url: string }; env: WikiEnv }) => {
    if (c.env.WIKI_PUBLIC_URL) return c.env.WIKI_PUBLIC_URL.replace(/\/$/, "");
    const u = new URL(c.req.url);
    return u.origin;
  };

  const isHttps = (c: { req: { url: string } }) => new URL(c.req.url).protocol === "https:";

  const buildPageLayout = async (
    c: any,
    repo: WikiRepository,
    opts: {
      title: string;
      bodyHtml: string;
      canonicalPath: string;
      toc?: any[];
      currentSlug?: string;
      pageStyles?: string[];
      description?: string;
      isContentPage?: boolean;
      isMainPage?: boolean;
      breadcrumbs?: Array<{ name: string; url: string }>;
      pageMeta?: import("./views/layout.js").PageMetaHead;
    }
  ) => {
    const db = getDb(c.env);
    const tenantRepo = new TenantRepository(db);
    const [settings, treePages, auth, resolvedTenant, pendingCount, siteStats] = await Promise.all([
      repo.getSettings(),
      repo.getAllPages({ limit: 200 }),
      resolveAuth(c.req.raw, db, c.env),
      resolveTenantFromRequest(c.req.raw, tenantRepo).catch(() => null),
      repo.countPendingEdits().catch(() => 0),
      opts.isMainPage ? repo.getStats().catch(() => undefined) : Promise.resolve(undefined),
    ]);
    const rawDefaultSkin = String(settings.default_ui_skin || c.env.WIKI_DEFAULT_UI_SKIN || "modern").trim().toLowerCase();
    const defaultUiSkin: "modern" | "classic" = rawDefaultSkin === "classic" ? "classic" : "modern";
    const rawQuerySkin = String(c.req.query("ui") || c.req.query("skin") || "").trim().toLowerCase();
    const initialUiSkin: "modern" | "classic" =
      rawQuerySkin === "classic" || rawQuerySkin === "modern" ? rawQuerySkin : defaultUiSkin;
    return renderLayout({
      title: opts.title,
      siteName: c.env.WIKI_SITE_NAME || resolvedTenant?.tenant.display_name || settings.site_name,
      docsBaseUrl: resolvedTenant?.tenant.docs_url || c.env.HYBRID_DOCS_URL || settings.docs_base_url,
      publicUrl: getPublicUrl(c),
      canonicalPath: opts.canonicalPath,
      stickyTablesDefault: settings.sticky_tables_default !== "off",
      auth,
      toc: opts.toc,
      treePages,
      currentSlug: opts.currentSlug,
      pageStyles: opts.pageStyles,
      themePresetCss: getThemePresetCss(c.env.WIKI_THEME_PRESET),
      themePresetKey: getThemePresetKey(c.env.WIKI_THEME_PRESET),
      defaultUiSkin,
      initialUiSkin,
      isMainPage: opts.isMainPage,
      siteStats,
      tenantDesignSystemCss: resolvedTenant?.tenant.design_system_css_cache || undefined,
      orgName: c.env.WIKI_ORG_NAME || "antora-supplemental",
      orgUrl: c.env.WIKI_ORG_URL || "https://antora-supplemental.org/",
      partnerLinks: getPartnerOrgLinks(c.env.WIKI_ORG_KEY),
      pendingCount,
      description: opts.description,
      isContentPage: opts.isContentPage,
      breadcrumbs: opts.breadcrumbs,
      pageMeta: opts.pageMeta,
      bodyHtml: opts.bodyHtml,
    });
  };

  // Health check
  app.get("/healthz", async (c) => {
    try {
      const db = getDb(c.env);
      const repo = new WikiRepository(db);
      const stats = await repo.getStats();
      return c.json({ ok: true, db: "ok", stats });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  // Robots, Sitemap & Favicon (web-crawlability & branding)
  app.get("/favicon.svg", (c) => {
    const svg = getFaviconSvg(c.env.WIKI_THEME_PRESET);
    return c.body(svg, 200, {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    });
  });

  app.get("/favicon.ico", (c) => c.redirect("/favicon.svg", 302));

  app.get("/robots.txt", (c) => {
    const pub = getPublicUrl(c);
    return c.text(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /special/\nSitemap: ${pub}/sitemap.xml\n`);
  });

  app.get("/sitemap.xml", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const pub = getPublicUrl(c);
    const pages = await repo.getAllPages({ limit: 1000 });
    const urls = pages
      .filter((p) => !p.is_redirect && p.namespace !== 10)
      .map(
        (p) =>
          `  <url><loc>${escapeHtml(pub + slugToHref(p.slug))}</loc><lastmod>${escapeHtml(p.updated_at.slice(0, 10))}</lastmod></url>`
      )
      .join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
    return c.body(xml, 200, { "Content-Type": "application/xml; charset=utf-8" });
  });

  // Stable redirect route for Antora 3 static builds (/w/redirect?slug=...)
  app.get("/w/redirect", async (c) => {
    const rawSlug = c.req.query("slug") || "Main_Page";
    const repo = new WikiRepository(getDb(c.env));
    const parsed = parseTitle(rawSlug);
    const found = await repo.getPageByTitle(parsed.fullTitle);
    if (found?.page.is_redirect && found.page.redirect_target) {
      return c.redirect(slugToHref(found.page.redirect_target), 302);
    }
    return c.redirect(slugToHref(parsed.slug), 302);
  });

  // Root redirects to /wiki/Main_Page
  app.get("/", (c) => c.redirect("/wiki/Main_Page", 302));

  // Media file serving
  app.get("/files/:filename", async (c) => {
    const db = getDb(c.env);
    const fname = decodeURIComponent(c.req.param("filename"));
    const media = await loadMediaFile(db, fname);
    if (!media) return c.text("File not found", 404);
    return new Response(media.bytes as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": media.mimeType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  });

  // --- AUTH FORM HANDLERS ---
  app.post("/special/signup", async (c) => {
    const db = getDb(c.env);
    const existingCount = await db.first<{ c: number }>("SELECT COUNT(*) AS c FROM users");
    if (Number(existingCount?.c ?? 0) > 0) {
      return c.redirect("/wiki/Special:Login?error=" + encodeURIComponent("Admin account already exists. Please log in."), 302);
    }
    const fd = await c.req.parseBody();
    const username = String(fd.username || "").trim();
    const email = String(fd.email || "").trim();
    const password = String(fd.password || "");
    if (!username || !email || password.length < 8) {
      return c.redirect("/wiki/Special:Login?error=" + encodeURIComponent("Username, email, and 8+ char password required."), 302);
    }
    const pwHash = await hashPassword(password);
    const ins = await db.execute(
      "INSERT INTO users (username, email, password_hash, role, auth_provider) VALUES (?, ?, ?, 'admin', 'local')",
      [username, email, pwHash]
    );
    const sess = await createSession(db, ins.lastInsertRowid);
    c.header("Set-Cookie", buildSessionCookie(sess, isHttps(c)));
    return c.redirect("/wiki/Special:Settings?flash=" + encodeURIComponent("Admin account created."), 302);
  });

  app.post("/special/login", async (c) => {
    const db = getDb(c.env);
    const fd = await c.req.parseBody();
    const username = String(fd.username || "").trim();
    const password = String(fd.password || "");
    const user = await db.first<{ id: number; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)",
      [username, username]
    );
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return c.redirect("/wiki/Special:Login?error=" + encodeURIComponent("Invalid username or password."), 302);
    }
    const sess = await createSession(db, user.id);
    c.header("Set-Cookie", buildSessionCookie(sess, isHttps(c)));
    return c.redirect("/wiki/Main_Page", 302);
  });

  app.post("/special/logout", async (c) => {
    c.header("Set-Cookie", clearSessionCookie(isHttps(c)));
    return c.redirect("/wiki/Main_Page", 302);
  });

  // --- OIDC AUTHORIZATION CODE + PKCE ---
  app.get("/auth/oidc/start", async (c) => {
    const db = getDb(c.env);
    try {
      const callbackUrl = `${getPublicUrl(c)}/auth/oidc/callback`;
      const returnTo = c.req.query("returnTo") || "/wiki/Main_Page";
      const target = await startOidcLogin(db, c.env, callbackUrl, returnTo, externalFetch);
      return c.redirect(target, 302);
    } catch (err) {
      return c.redirect(
        "/wiki/Special:Login?error=" + encodeURIComponent(err instanceof Error ? err.message : String(err)),
        302
      );
    }
  });

  app.get("/auth/oidc/callback", async (c) => {
    const db = getDb(c.env);
    const code = c.req.query("code") || "";
    const state = c.req.query("state") || "";
    if (!code || !state) {
      return c.redirect("/wiki/Special:Login?error=" + encodeURIComponent("Missing OIDC code or state."), 302);
    }
    try {
      const callbackUrl = `${getPublicUrl(c)}/auth/oidc/callback`;
      const result = await completeOidcCallback(db, c.env, { code, state, callbackUrl }, externalFetch);
      const sess = await createSession(db, result.userId);
      c.header("Set-Cookie", buildSessionCookie(sess, isHttps(c)));
      return c.redirect(result.returnTo || "/wiki/Main_Page", 302);
    } catch (err) {
      return c.redirect(
        "/wiki/Special:Login?error=" + encodeURIComponent(err instanceof Error ? err.message : String(err)),
        302
      );
    }
  });

  // --- PENDING CHANGES MODERATION QUEUE ---
  app.post("/special/pending/:id/approve", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!canReviewPending(auth)) return c.text("Steward/editor role required", 403);
    const fd = await c.req.parseBody();
    const repo = new WikiRepository(db);
    const res = await repo.approvePendingEdit(Number(c.req.param("id")), auth.username, String(fd.note || ""));
    if (!res) return c.redirect("/wiki/Special:PendingChanges?flash=" + encodeURIComponent("Pending edit not found or already reviewed."), 302);
    return c.redirect("/wiki/Special:PendingChanges?flash=" + encodeURIComponent(`Approved & published ${res.pending.full_title} (rev #${res.savedRevId}).`), 302);
  });

  app.post("/special/pending/:id/reject", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!canReviewPending(auth)) return c.text("Steward/editor role required", 403);
    const fd = await c.req.parseBody();
    const repo = new WikiRepository(db);
    const res = await repo.rejectPendingEdit(Number(c.req.param("id")), auth.username, String(fd.note || ""));
    if (!res) return c.redirect("/wiki/Special:PendingChanges?flash=" + encodeURIComponent("Pending edit not found or already reviewed."), 302);
    return c.redirect("/wiki/Special:PendingChanges?flash=" + encodeURIComponent(`Rejected pending edit #${res.id} for ${res.full_title}.`), 302);
  });

  app.post("/special/login/reset-request", async (c) => {
    const db = getDb(c.env);
    const fd = await c.req.parseBody();
    const identifier = String(fd.identifier || "").trim();
    await createPasswordResetToken(db, identifier);
    // Uniform response (per general/login-reset.md) + honest outbound email notice
    const mailNote = c.env.MAIL_API_KEY
      ? "If that account exists, a password reset link has been sent."
      : "If that account exists, a reset token was generated. Note: outbound email is not yet configured on this instance (set MAIL_API_KEY + MAIL_FROM).";
    return c.redirect("/wiki/Special:Login?notice=" + encodeURIComponent(mailNote), 302);
  });

  app.post("/special/login/reset-confirm", async (c) => {
    const db = getDb(c.env);
    const fd = await c.req.parseBody();
    const ok = await consumePasswordResetToken(db, String(fd.token || ""), String(fd.password || ""));
    if (!ok) {
      return c.redirect("/wiki/Special:Login?error=" + encodeURIComponent("Invalid or expired reset token (password must be 8+ characters)."), 302);
    }
    return c.redirect("/wiki/Special:Login?notice=" + encodeURIComponent("Password updated and all previous sessions revoked. Please sign in."), 302);
  });

  // --- SETTINGS / BACKUP / TOKEN FORMS ---
  app.post("/special/settings", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.text("Admin required", 403);
    const fd = await c.req.parseBody();
    const repo = new WikiRepository(db);
    const rawDefaultModel = String(fd.default_content_model || "wikitext").trim().toLowerCase();
    const safeDefaultModel = ["wikitext", "centrmark", "asciidoc", "markdown"].includes(rawDefaultModel)
      ? rawDefaultModel
      : "wikitext";
    const rawDefaultSkin = String(fd.default_ui_skin || "modern").trim().toLowerCase();
    const safeDefaultSkin = rawDefaultSkin === "classic" ? "classic" : "modern";
    await repo.updateSettings(
      {
        site_name: String(fd.site_name || "Antora Supplemental Wiki"),
        docs_base_url: String(fd.docs_base_url || "https://docs.antora-supplemental.org"),
        sticky_tables_default: String(fd.sticky_tables_default || "on"),
        default_ui_skin: safeDefaultSkin,
        default_content_model: safeDefaultModel,
        edit_policy: String(fd.edit_policy || "auth-required"),
        backup_schedule: String(fd.backup_schedule || "daily"),
        backup_repo: String(fd.backup_repo || ""),
        backup_branch: String(fd.backup_branch || "main"),
        backup_path_prefix: String(fd.backup_path_prefix || "wiki-backup"),
      },
      auth.username
    );
    return c.redirect("/wiki/Special:Settings?flash=" + encodeURIComponent("Settings saved."), 302);
  });

  app.post("/special/backup/run", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.text("Admin required", 403);
    const repo = new WikiRepository(db);
    const res = await runGitHubBackup(repo, c.env, "manual");
    return c.redirect("/wiki/Special:Settings?flash=" + encodeURIComponent(res.message), 302);
  });

  app.post("/special/tokens", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.text("Admin required", 403);
    const fd = await c.req.parseBody();
    const label = String(fd.label || "agent-token").trim();
    const role = fd.role === "admin" ? "admin" : "agent";
    const tok = await createApiToken(db, label, auth.username, role);
    return c.redirect("/wiki/Special:Settings?newToken=" + encodeURIComponent(tok.rawToken), 302);
  });

  app.post("/special/tokens/:id/revoke", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.text("Admin required", 403);
    await db.execute("UPDATE api_tokens SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), Number(c.req.param("id"))]);
    return c.redirect("/wiki/Special:Settings?flash=" + encodeURIComponent("Token revoked."), 302);
  });

  // --- REST API /api/v1/* ---
  app.get("/api/v1/openapi.json", (c) =>
    c.json({
      openapi: "3.1.0",
      info: { title: "Antora Supplemental Hybrid Wiki API", version: "0.1.0" },
      servers: [{ url: getPublicUrl(c) }],
      paths: {
        "/api/v1/pages": { get: { summary: "List wiki pages" } },
        "/api/v1/pages/{title}": { get: { summary: "Get page" }, put: { summary: "Create or update page" }, delete: { summary: "Soft delete page" } },
        "/api/v1/pages/{title}/move": { post: { summary: "Move page with optional redirect" } },
        "/api/v1/pages/{title}/revisions": { get: { summary: "Revision history" } },
        "/api/v1/search": { get: { summary: "Unified FTS5 search across Wiki and Antora 3 Docs" } },
        "/api/v1/slugs": { get: { summary: "Live slug/redirect registry for Antora 3 wiki-bridge" } },
        "/api/v1/antora/ingest": { post: { summary: "Ingest Antora 3 manifest and HTML fragments" } },
        "/api/v1/backup/run": { post: { summary: "Trigger manual GitHub backup commit" } },
        "/api/v1/backup/download": { get: { summary: "Download full wiki backup JSON archive" } },
        "/w/api.php": { get: { summary: "MediaWiki Action API compatible endpoint" }, post: { summary: "MediaWiki Action API edit endpoint" } },
      },
    })
  );

  app.get("/api/v1/pages", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const nsRaw = c.req.query("namespace");
    const pages = await repo.getAllPages({
      namespace: nsRaw !== undefined && nsRaw !== "" ? Number(nsRaw) : undefined,
      prefix: c.req.query("prefix") || undefined,
      limit: Math.min(500, Number(c.req.query("limit") || 200)),
    });
    return c.json({ pages });
  });

  app.get("/api/v1/pages/:title", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const found = await repo.getPageByTitle(decodeURIComponent(c.req.param("title")));
    if (!found) return c.json({ error: "Not found" }, 404);
    const metadata = extractPageMetadataFromRow(found.page);
    return c.json({
      title: found.page.full_title,
      slug: found.page.slug,
      namespace: found.page.namespace,
      contentModel: found.page.content_model,
      isRedirect: Boolean(found.page.is_redirect),
      redirectTarget: found.page.redirect_target,
      latestRevId: found.page.latest_rev_id,
      raw: found.latestRevision?.raw_content || "",
      html: found.page.rendered_html,
      categories: JSON.parse(found.page.categories_json || "[]"),
      toc: JSON.parse(found.page.rendered_toc_json || "[]"),
      metadata,
      latestAuthor: found.latestRevision
        ? {
            name: found.latestRevision.author_name,
            harness: found.latestRevision.agent_harness || "",
            model: found.latestRevision.agent_model || "",
            sourceKind: found.latestRevision.source_kind,
          }
        : null,
      updatedAt: found.page.updated_at,
    });
  });

  app.put("/api/v1/pages/:title", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    const access = getEditAccess(auth, settings.edit_policy);
    if (access === "denied") return c.json({ error: "Authentication or org membership required" }, 401);
    const body = (await c.req.json()) as {
      title?: string;
      content: string;
      contentModel?: ContentModel;
      summary?: string;
      isMinor?: boolean;
      baseRevId?: number | null;
      section?: number;
      metadata?: PageContextMetadata;
      harness?: string;
      model?: string;
    };
    const rawTitle = body.title || decodeURIComponent(c.req.param("title"));
    if (access === "pending") {
      const pending = await repo.createPendingEdit({
        title: rawTitle,
        content: body.content ?? "",
        contentModel: body.contentModel,
        baseRevId: body.baseRevId,
        summary: body.summary || "",
        authorName: auth.username,
        authorId: auth.id,
        authorProvider: auth.provider || "oidc",
        metadata: body.metadata,
        agentHarness: body.harness,
        agentModel: body.model,
      });
      return c.json(
        {
          queued: true,
          pendingEditId: pending.id,
          title: pending.full_title,
          slug: pending.page_slug,
          message: "Edit submitted for steward review (Special:PendingChanges).",
        },
        202
      );
    }
    const saved = await repo.savePage({
      title: rawTitle,
      content: body.content ?? "",
      contentModel: body.contentModel,
      summary: body.summary || "",
      authorName: auth.username,
      authorId: auth.id,
      sourceKind: auth.via === "bearer" || auth.via === "bootstrap" ? "agent" : "human",
      isMinor: Boolean(body.isMinor),
      baseRevId: body.baseRevId,
      section: body.section,
      metadata: body.metadata,
      agentHarness: body.harness,
      agentModel: body.model,
    });
    if (saved.conflict) {
      return c.json({ error: "Edit conflict: page was modified since baseRevId", latestRevId: saved.page.latest_rev_id }, 409);
    }
    try {
      const fedDispatch = new FederationService(db);
      const latestEv = (await fedDispatch.listChangeEvents({ limit: 1 }))[0];
      if (latestEv) await fedDispatch.dispatchWebhooksForEvent(latestEv, externalFetch).catch(() => {});
    } catch {
      // Migration 0004 (entity_change_events / webhook_subscriptions) not applied on this DB
    }
    return c.json({
      title: saved.page.full_title,
      slug: saved.page.slug,
      revId: saved.revision.id,
      sizeBytes: saved.revision.size_bytes,
      sizeDelta: saved.revision.size_delta,
      metadata: extractPageMetadataFromRow(saved.page),
      updatedAt: saved.page.updated_at,
    });
  });

  app.post("/api/v1/pages/:title/talk-reply", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.redirect("/wiki/Special:Login", 302);
    const fd = await c.req.parseBody();
    const message = String(fd.message || "").trim();
    const slug = decodeURIComponent(c.req.param("title"));
    if (message) {
      const existing = await repo.getPageByTitle(slug);
      const prev = existing?.latestRevision?.raw_content || "";
      const next = `${prev}\n\n:${message} ~~~~`.trim();
      await repo.savePage({
        title: slug,
        content: next,
        summary: "Talk page reply",
        authorName: auth.username,
        authorId: auth.id,
        sourceKind: "human",
      });
    }
    return c.redirect(slugToHref(slug), 302);
  });

  app.post("/api/v1/pages/:title/restore/:revId", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.redirect("/wiki/Special:Login", 302);
    const slug = decodeURIComponent(c.req.param("title"));
    const rev = await repo.getRevision(Number(c.req.param("revId")));
    if (!rev) return c.text("Revision not found", 404);
    await repo.savePage({
      title: slug,
      content: rev.raw_content,
      contentModel: rev.content_model,
      summary: `Restored revision #${rev.id}`,
      authorName: auth.username,
      authorId: auth.id,
      sourceKind: "human",
    });
    return c.redirect(slugToHref(slug), 302);
  });

  app.post("/api/v1/pages/:title/move", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.json({ error: "Authentication required" }, 401);
    const body = (await c.req.json()) as { to: string; leaveRedirect?: boolean; summary?: string };
    try {
      const res = await repo.movePage(decodeURIComponent(c.req.param("title")), body.to, body.leaveRedirect !== false, auth.username, body.summary || "");
      try {
        const fedDispatch = new FederationService(db);
        const renamedEvents = await fedDispatch.listChangeEvents({ types: ["page.renamed"], limit: 1 });
        if (renamedEvents[0]) await fedDispatch.dispatchWebhooksForEvent(renamedEvents[0], externalFetch).catch(() => {});
      } catch {
        // Migration 0004 not applied on this DB
      }
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 409);
    }
  });

  app.delete("/api/v1/pages/:title", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const ok = await repo.deletePage(decodeURIComponent(c.req.param("title")), auth.username, c.req.query("summary") || "");
    if (ok) {
      try {
        const fedDispatch = new FederationService(db);
        const delEvents = await fedDispatch.listChangeEvents({ types: ["page.deleted"], limit: 1 });
        if (delEvents[0]) await fedDispatch.dispatchWebhooksForEvent(delEvents[0], externalFetch).catch(() => {});
      } catch {
        // Migration 0004 not applied on this DB
      }
    }
    return ok ? c.json({ deleted: true }) : c.json({ error: "Not found" }, 404);
  });

  app.get("/api/v1/pages/:title/revisions", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const found = await repo.getPageByTitle(decodeURIComponent(c.req.param("title")));
    if (!found) return c.json({ error: "Not found" }, 404);
    const revisions = await repo.getRevisions(found.page.id, Math.min(100, Number(c.req.query("limit") || 50)));
    return c.json({ title: found.page.full_title, revisions });
  });

  app.post("/api/v1/preview", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const body = (await c.req.json()) as { title?: string; content: string; contentModel?: ContentModel };
    const { result } = await repo.renderPreview({
      title: body.title || "Preview",
      rawContent: body.content || "",
      contentModel: body.contentModel || "wikitext",
    });
    return c.json({ html: result.html, toc: result.toc, categories: result.categories, links: result.links });
  });

  app.post("/api/v1/diff/preview", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const body = (await c.req.json()) as { slug: string; content: string; section?: number };
    const found = await repo.getPageByTitle(body.slug);
    const oldText = found?.latestRevision
      ? body.section && body.section > 0
        ? extractSection(found.latestRevision.raw_content, body.section)
        : found.latestRevision.raw_content
      : "";
    const rows = computeDiff(oldText, body.content || "");
    return c.json({ html: renderDiffTable(rows), rows });
  });

  app.get("/api/v1/search", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const q = c.req.query("q") || "";
    const scope = (c.req.query("scope") as "all" | "wiki" | "docs") || "all";
    const limit = Number(c.req.query("limit") || 15);
    return c.json(await repo.unifiedSearch(q, { scope, limit }));
  });

  app.get("/api/v1/slugs", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json(await repo.getSlugRegistry());
  });

  app.get("/api/v1/templates", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ templates: await repo.getAllPages({ namespace: 10, limit: 200 }) });
  });

  app.get("/api/v1/categories", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ categories: await repo.listCategories() });
  });

  app.get("/api/v1/recent-changes", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ changes: await repo.getRecentChanges(Number(c.req.query("limit") || 50)) });
  });

  app.get("/api/v1/antora/manifests", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ manifests: await repo.getAntoraManifests() });
  });

  app.get("/api/v1/antora/pages", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ pages: await repo.getAntoraPages(Number(c.req.query("limit") || 200)) });
  });

  app.get("/api/v1/antora/drift", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ drifted: await repo.getDriftedRefs() });
  });

  app.post("/api/v1/antora/ingest", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth) && auth.role !== "agent") return c.json({ error: "API token or admin required" }, 401);
    const manifest = (await c.req.json()) as AntoraManifestInput;
    if (!manifest.manifestVersion || !Array.isArray(manifest.pages)) {
      return c.json({ error: "manifestVersion and pages[] are required" }, 400);
    }
    const res = await repo.ingestAntoraManifest(manifest, auth.username);
    return c.json(res);
  });

  app.get("/api/v1/settings", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ settings: await repo.getSettings() });
  });

  app.put("/api/v1/settings", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const repo = new WikiRepository(db);
    const body = (await c.req.json()) as Record<string, string>;
    return c.json({ settings: await repo.updateSettings(body, auth.username) });
  });

  app.get("/api/v1/backup/history", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    return c.json({ runs: await repo.getBackupHistory(30) });
  });

  app.post("/api/v1/backup/run", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const repo = new WikiRepository(db);
    return c.json(await runGitHubBackup(repo, c.env, "manual"));
  });

  app.get("/api/v1/backup/download", async (c) => {
    const repo = new WikiRepository(getDb(c.env));
    const snapshot = await buildBackupSnapshot(repo);
    return c.body(JSON.stringify(snapshot, null, 2), 200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="antora-wiki-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  });

  app.post("/api/v1/admin/seed", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const repo = new WikiRepository(db);
    const body = (await c.req.json().catch(() => ({}))) as { profile?: string };
    const profileRaw = (body.profile || c.env.WIKI_SEED_PROFILE || "antora-supplemental").toLowerCase();
    const profile = profileRaw === "devcentr" ? "devcentr" : "antora-supplemental";
    return c.json(await seedWikiDatabase(repo, profile));
  });

  // --- Multi-tenant registry, Domain Connect onboarding, and design-system.kdl sync ---
  app.get("/api/v1/tenants", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    const tenantRepo = new TenantRepository(db);
    const tenants = await tenantRepo.listTenants(isAdmin(auth));
    return c.json({ tenants });
  });

  app.post("/api/v1/tenants", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.slug || !body.display_name) {
      return c.json({ error: "slug and display_name are required" }, 400);
    }
    const tenantRepo = new TenantRepository(db);
    try {
      const tenant = await tenantRepo.registerTenant({
        slug: String(body.slug),
        display_name: String(body.display_name),
        owner_org: body.owner_org ? String(body.owner_org) : "",
        visibility: body.visibility === "private" ? "private" : "public",
        routing_mode:
          body.routing_mode === "subpath" || body.routing_mode === "path_prefix"
            ? body.routing_mode
            : "subdomain",
        custom_hostname: body.custom_hostname ? String(body.custom_hostname) : null,
        base_path: body.base_path ? String(body.base_path) : undefined,
        docs_url: body.docs_url ? String(body.docs_url) : "",
        design_system_url: body.design_system_url ? String(body.design_system_url) : "",
        dns_provider: body.dns_provider ? String(body.dns_provider) : "",
      });
      const targetHost = new URL(getPublicUrl(c)).hostname;
      const domain = tenant.custom_hostname || `${tenant.slug}.example.org`;
      const discovery = body.skip_dns_discovery
        ? { supported: false, apexDomain: domain, reason: "Discovery skipped" }
        : await discoverDomainConnect(domain);
      const onboarding = buildOnboardingPlan({
        domain,
        subdomain: domain.split(".")[0],
        routingMode: tenant.routing_mode,
        tenantSlug: tenant.slug,
        basePath: tenant.base_path || undefined,
        targetHost,
        verifyToken: tenant.dns_verification_token,
        discovery,
      });
      return c.json({ tenant, onboarding }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get("/api/v1/tenants/:slug/dns/onboarding", async (c) => {
    const db = getDb(c.env);
    const tenantRepo = new TenantRepository(db);
    const tenant = await tenantRepo.getTenantBySlug(c.req.param("slug"));
    if (!tenant) return c.json({ error: "Tenant not found" }, 404);
    const domain = c.req.query("domain") || tenant.custom_hostname || `${tenant.slug}.example.org`;
    const targetHost = new URL(getPublicUrl(c)).hostname;
    const discovery = await discoverDomainConnect(domain);
    const plan = buildOnboardingPlan({
      domain,
      subdomain: c.req.query("subdomain") || domain.split(".")[0] || "wiki",
      routingMode: tenant.routing_mode,
      tenantSlug: tenant.slug,
      basePath: tenant.base_path || undefined,
      targetHost,
      verifyToken: tenant.dns_verification_token,
      discovery,
      redirectUri: c.req.query("redirect_uri") || undefined,
    });
    return c.json({ tenant: tenant.slug, plan });
  });

  app.post("/api/v1/tenants/:slug/design-system/refresh", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const tenantRepo = new TenantRepository(db);
    const tenant = await tenantRepo.getTenantBySlug(c.req.param("slug"));
    if (!tenant) return c.json({ error: "Tenant not found" }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { url?: string };
    const dsUrl = body.url || tenant.design_system_url;
    if (!dsUrl) return c.json({ error: "No design_system_url configured" }, 400);
    try {
      const { css, spec } = await fetchAndCompileDesignSystem(dsUrl);
      await tenantRepo.updateTenantDesignSystem(tenant.slug, css);
      return c.json({ ok: true, slug: tenant.slug, source: dsUrl, version: spec.version, cssBytes: css.length });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get("/api/v1/catalog/extensions", async (c) => {
    const catalogUrl = c.env.WIKI_CATALOG_URL || DEFAULT_WIKI_CATALOG_URL;
    const ifNoneMatch = c.req.header("If-None-Match") || undefined;
    try {
      const result = await fetchWikiCatalog(catalogUrl, { etag: ifNoneMatch });
      const headers: Record<string, string> = {
        "Cache-Control": "public, max-age=300",
      };
      if (result.etag) headers.ETag = result.etag;
      if (result.notModified) {
        return new Response(null, { status: 304, headers });
      }
      return c.json(
        {
          source: catalogUrl,
          revision: result.revision,
          total: result.items.length,
          items: result.items,
        },
        200,
        headers
      );
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : String(err) },
        502
      );
    }
  });

  app.post("/api/v1/tenants/:slug/extensions/install", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const tenantRepo = new TenantRepository(db);
    const tenant = await tenantRepo.getTenantBySlug(c.req.param("slug"));
    if (!tenant) return c.json({ error: "Tenant not found" }, 404);
    const body = (await c.req.json().catch(() => ({}))) as {
      kind?: string;
      designSystemUrl?: string;
      templates?: TemplatePackEntry[];
    };
    const wikiRepo = new WikiRepository(db);
    try {
      const installed = await installDeclarativeArtifact({
        kind: String(body.kind || ""),
        designSystemUrl: body.designSystemUrl,
        templates: body.templates,
        tenantSlug: tenant.slug,
        tenantRepo,
        wikiRepo,
        actor: auth.username,
      });
      return c.json(installed);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  // --- Wiki Federation Protocol v1.1 Discovery ---
  app.get("/.well-known/wiki-federation.json", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db);
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const modelVer = await fed.getCoreModelVersion();
    return c.json(fed.getWellKnownDescriptor(getPublicUrl(c), siteName, c.req.query("prefix") || undefined, modelVer));
  });

  // --- Layer 1: Permissionless Public UUID Map, Delta Cursor, Atom/RSS Feeds & WebSub Webhooks ---
  app.get("/api/v1/federation/uuid-map", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db);
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const { map, etag } = await fed.buildUuidMap(getPublicUrl(c), siteName);
    if (c.req.header("if-none-match") === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag } });
    }
    return new Response(JSON.stringify(map), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", ETag: etag, "Cache-Control": "public, max-age=30" },
    });
  });

  app.get("/api/v1/federation/uuid-map/changes", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const sinceRaw = c.req.query("since");
    const typesRaw = c.req.query("types");
    const types = typesRaw ? typesRaw.split(",").map((t) => t.trim()).filter(Boolean) : undefined;
    const [events, latestCursor, coreModelVersion] = await Promise.all([
      fed.listChangeEvents({
        since: sinceRaw !== undefined ? Number(sinceRaw) : undefined,
        types,
        limit: c.req.query("limit") ? Number(c.req.query("limit")) : 200,
      }),
      fed.getLatestCursor(),
      fed.getCoreModelVersion(),
    ]);
    return c.json({ protocolVersion: "1.1", coreModelVersion, latestCursor, events });
  });

  app.get("/feeds/uuid-map.atom", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db);
    const pub = getPublicUrl(c);
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const events = await fed.listChangeEvents({ limit: 80 });
    const xml = renderAtomFeed({
      id: `${pub}/feeds/uuid-map.atom`,
      title: `${siteName} — UUID Map & Core Model Changes`,
      subtitle: "Permissionless feed of page renames, deletions, UUID updates, and core-model version bumps.",
      selfUrl: `${pub}/feeds/uuid-map.atom`,
      alternateUrl: `${pub}/wiki/Special:Federation`,
      items: events.map((ev) => ({
        id: `urn:uuid:${ev.event_uuid}`,
        title: `[${ev.event_type}] ${ev.title || ev.slug || ev.entity_uuid || "change"}`,
        link: ev.slug ? `${pub}/wiki/${encodeURIComponent(ev.slug)}` : `${pub}/wiki/Special:Federation`,
        summary: ev.summary || (ev.old_slug ? `Renamed from ${ev.old_slug} to ${ev.slug} (uuid: ${ev.entity_uuid})` : `Model ${ev.model_version}`),
        updatedAt: ev.created_at,
        category: ev.event_type,
      })),
    });
    return c.body(xml, 200, { "Content-Type": "application/atom+xml; charset=utf-8" });
  });

  app.get("/feeds/changes.rss", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db);
    const pub = getPublicUrl(c);
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const events = await fed.listChangeEvents({ limit: 60 });
    const xml = renderRssFeed({
      title: `${siteName} — Recent Changes & Core Model Feed`,
      description: "RSS 2.0 stream of public wiki changes, renames, and core-model updates.",
      link: `${pub}/wiki/Main_Page`,
      selfUrl: `${pub}/feeds/changes.rss`,
      items: events.map((ev) => ({
        id: `urn:uuid:${ev.event_uuid}`,
        title: `[${ev.event_type}] ${ev.title || ev.slug || ev.model_version}`,
        link: ev.slug ? `${pub}/wiki/${encodeURIComponent(ev.slug)}` : `${pub}/wiki/Special:Federation`,
        summary: ev.summary || `${ev.event_type} (model ${ev.model_version})`,
        updatedAt: ev.created_at,
        category: ev.event_type,
      })),
    });
    return c.body(xml, 200, { "Content-Type": "application/rss+xml; charset=utf-8" });
  });

  app.get("/feeds/page/:id", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db);
    const pub = getPublicUrl(c);
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const rawId = decodeURIComponent(c.req.param("id")).replace(/\.atom$/i, "");
    let page = await repo.getPageBySlug(rawId);
    let pageUuid = "";
    if (!page) {
      const ident = await db.first<{ page_id: number; page_uuid: string }>("SELECT page_id, page_uuid FROM page_identities WHERE page_uuid = ?", [rawId]);
      if (ident) {
        pageUuid = ident.page_uuid;
        page = await db.first("SELECT * FROM pages WHERE id = ?", [ident.page_id]);
      }
    }
    if (!page) return c.text("Page not found", 404);
    if (!pageUuid) pageUuid = (await fed.ensurePageIdentity(page.id)).pageUuid;
    const events = await fed.listChangeEvents({ entityUuid: pageUuid, limit: 40 });
    const xml = renderAtomFeed({
      id: `urn:uuid:${pageUuid}`,
      title: `${page.full_title} — ${siteName} Page Feed`,
      subtitle: `Change feed for page UUID ${pageUuid}`,
      selfUrl: `${pub}/feeds/page/${encodeURIComponent(pageUuid)}.atom`,
      alternateUrl: `${pub}/wiki/${encodeURIComponent(page.slug)}`,
      updatedAt: events[0]?.created_at || page.updated_at,
      items: events.map((ev) => ({
        id: `urn:uuid:${ev.event_uuid}`,
        title: `[${ev.event_type}] ${ev.title || page!.full_title}`,
        link: `${pub}/wiki/${encodeURIComponent(ev.slug || page!.slug)}`,
        summary: ev.summary || (ev.old_slug ? `Renamed from ${ev.old_slug} to ${ev.slug}` : ev.event_type),
        updatedAt: ev.created_at,
        category: ev.event_type,
      })),
    });
    return c.body(xml, 200, { "Content-Type": "application/atom+xml; charset=utf-8" });
  });

  app.post("/api/v1/federation/webhooks/subscribe", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.callbackUrl) return c.json({ error: "callbackUrl is required" }, 400);
    try {
      const sub = await fed.subscribeWebhook({
        callbackUrl: String(body.callbackUrl),
        topics: Array.isArray(body.topics) ? body.topics.map(String) : undefined,
        secret: body.secret ? String(body.secret) : undefined,
        fetchImpl: externalFetch,
        skipVerify: Boolean(body.skipVerify),
      });
      return c.json({ ok: true, id: sub.id, callbackUrl: sub.callbackUrl, topics: sub.topics, status: sub.status }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/federation/webhooks/unsubscribe", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.callbackUrl) return c.json({ error: "callbackUrl is required" }, 400);
    return c.json({ ok: await fed.unsubscribeWebhook(String(body.callbackUrl)) });
  });

  app.get("/api/v1/federation/subscriptions", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const footerOnly = c.req.query("footer") === "1";
    return c.json({ subscriptions: await fed.listSubscriptions(footerOnly) });
  });

  app.post("/api/v1/federation/subscriptions", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.baseUrl || !body.prefix) return c.json({ error: "baseUrl and prefix are required" }, 400);
    try {
      const res = await fed.createOneWaySubscription({
        baseUrl: String(body.baseUrl),
        prefix: String(body.prefix),
        displayName: body.displayName ? String(body.displayName) : undefined,
        listingKind: body.listingKind ? String(body.listingKind) : undefined,
        showInFooter: Boolean(body.showInFooter),
        registerWebhook: Boolean(body.registerWebhook),
        localPublicUrl: getPublicUrl(c),
        fetchImpl: externalFetch,
        skipWebhookVerify: Boolean(body.skipWebhookVerify),
      });
      return c.json(res, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/federation/subscriptions/:slug/sync", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    try {
      return c.json(await fed.syncSubscription(decodeURIComponent(c.req.param("slug")), externalFetch));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete("/api/v1/federation/subscriptions/:slug", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    const ok = await fed.deleteSubscription(decodeURIComponent(c.req.param("slug")));
    return ok ? c.json({ ok: true }) : c.json({ error: "Subscription not found" }, 404);
  });

  app.get("/api/v1/federation/resolve", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const prefix = c.req.query("prefix") || "";
    const target = c.req.query("target") || "";
    if (!prefix || !target) return c.json({ error: "prefix and target are required" }, 400);
    return c.json(await fed.resolveRemoteTarget(prefix, target));
  });

  app.get("/api/v1/federation/webhooks/receive/:slug", (c) => {
    const challenge = c.req.query("hub.challenge") || "";
    if (!challenge) return c.text("Missing hub.challenge", 400);
    return c.text(challenge, 200);
  });

  app.post("/api/v1/federation/webhooks/receive/:slug", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const rawBody = await c.req.text();
    const sig = c.req.header("x-wiki-signature-256") || null;
    try {
      return c.json(await fed.receiveSubscriptionWebhook(decodeURIComponent(c.req.param("slug")), rawBody, sig));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 401);
    }
  });

  app.post("/api/v1/federation/core-model/bump", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.version) return c.json({ error: "version is required" }, 400);
    try {
      return c.json(await fed.bumpCoreModelVersion({ version: String(body.version), summary: String(body.summary || ""), fetchImpl: externalFetch }));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  // --- Knowledge Graph & Multi-Slice Projections API ---
  app.get("/api/v1/graph/slices", async (c) => {
    const graphRepo = new GraphRepository(getDb(c.env));
    return c.json({ slices: await graphRepo.listSlices() });
  });

  app.get("/api/v1/graph/slice/:slug", async (c) => {
    const graphRepo = new GraphRepository(getDb(c.env));
    const tree = await graphRepo.getSliceTree(c.req.param("slug"));
    if (!tree) return c.json({ error: "Slice not found" }, 404);
    return c.json(tree);
  });

  app.get("/api/v1/graph/ego/:nodeKey", async (c) => {
    const graphRepo = new GraphRepository(getDb(c.env));
    const ego = await graphRepo.getEgoGraph(decodeURIComponent(c.req.param("nodeKey")));
    if (!ego) return c.json({ error: "Node not found" }, 404);
    return c.json(ego);
  });

  app.post("/api/v1/graph/nodes", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.json({ error: "Authentication required" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.nodeKey || !body.displayName) return c.json({ error: "nodeKey and displayName are required" }, 400);
    const graphRepo = new GraphRepository(db);
    try {
      const node = await graphRepo.upsertNode({
        nodeKey: String(body.nodeKey),
        pageId: body.pageId ? Number(body.pageId) : null,
        entityKind: (body.entityKind || "concept") as any,
        displayName: String(body.displayName),
        summary: body.summary ? String(body.summary) : "",
        entryPointTier: body.entryPointTier ? Number(body.entryPointTier) : 0,
        sliceTags: Array.isArray(body.sliceTags) ? body.sliceTags.map(String) : [],
        metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
      });
      return c.json({ node }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/graph/edges", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.json({ error: "Authentication required" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.fromNodeKey || !body.toNodeKey || !body.edgeType) {
      return c.json({ error: "fromNodeKey, toNodeKey, and edgeType are required" }, 400);
    }
    const graphRepo = new GraphRepository(db);
    try {
      const edge = await graphRepo.addEdge({
        fromNodeKey: String(body.fromNodeKey),
        toNodeKey: String(body.toNodeKey),
        edgeType: String(body.edgeType) as any,
        rootEligible: body.rootEligible !== false,
        directionality: body.directionality === "bidirectional" ? "bidirectional" : "directed",
        label: body.label ? String(body.label) : "",
        weight: body.weight ? Number(body.weight) : 0,
      });
      return c.json({ edge }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  // --- Claim Provenance & Contributor Badges API ---
  app.get("/api/v1/provenance/claims", async (c) => {
    const graphRepo = new GraphRepository(getDb(c.env));
    const claims = await graphRepo.listClaims({
      pageId: c.req.query("pageId") ? Number(c.req.query("pageId")) : undefined,
      nodeId: c.req.query("nodeId") ? Number(c.req.query("nodeId")) : undefined,
      scopeKey: c.req.query("scopeKey") || undefined,
      limit: c.req.query("limit") ? Number(c.req.query("limit")) : undefined,
    });
    return c.json({ claims });
  });

  app.post("/api/v1/provenance/claims", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.json({ error: "Authentication required" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.claimSummary || !body.scopeKey) return c.json({ error: "claimSummary and scopeKey are required" }, 400);
    const graphRepo = new GraphRepository(db);
    const claim = await graphRepo.addClaim({
      pageId: body.pageId ? Number(body.pageId) : null,
      nodeId: body.nodeId ? Number(body.nodeId) : null,
      claimSummary: String(body.claimSummary),
      scopeKey: String(body.scopeKey),
      scopeLabel: body.scopeLabel ? String(body.scopeLabel) : undefined,
      verificationStatus: body.verificationStatus || "observed",
      reproducibleSnippet: body.reproducibleSnippet ? String(body.reproducibleSnippet) : "",
      sourceUrl: body.sourceUrl ? String(body.sourceUrl) : "",
      authorName: auth.username,
      authorTier: body.authorTier || "community",
      observedAt: body.observedAt ? String(body.observedAt) : undefined,
    });
    return c.json({ claim }, 201);
  });

  app.get("/api/v1/provenance/badges", async (c) => {
    const graphRepo = new GraphRepository(getDb(c.env));
    return c.json({ badges: await graphRepo.listBadges(c.req.query("author") || undefined) });
  });

  app.post("/api/v1/provenance/badges", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.authorName || !body.badgeKind || !body.badgeLabel) {
      return c.json({ error: "authorName, badgeKind, and badgeLabel are required" }, 400);
    }
    const graphRepo = new GraphRepository(db);
    const badge = await graphRepo.upsertBadge({
      userId: body.userId ? Number(body.userId) : null,
      authorName: String(body.authorName),
      badgeKind: body.badgeKind,
      badgeLabel: String(body.badgeLabel),
      organization: body.organization ? String(body.organization) : "",
      reputationScore: body.reputationScore ? Number(body.reputationScore) : 0,
      verifiedBy: auth.username,
    });
    return c.json({ badge }, 201);
  });

  // --- Wiki Federation Protocol v1 & Admin Notifications API ---
  app.get("/api/v1/federation/peers", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    const fed = new FederationService(db);
    return c.json({ peers: await fed.listPeers(isAdmin(auth)) });
  });

  app.get("/api/v1/federation/handshakes", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    return c.json({ handshakes: await fed.listHandshakes(c.req.query("status") || undefined) });
  });

  app.post("/api/v1/federation/handshake/request", async (c) => {
    const db = getDb(c.env);
    const notifier = new AdminNotifier(db, c.env, externalFetch);
    const fed = new FederationService(db, notifier);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.peerUrl || !body.proposedPrefix) {
      return c.json({ error: "peerUrl and proposedPrefix are required" }, 400);
    }
    try {
      const handshake = await fed.receiveInboundHandshake({
        handshakeId: body.handshakeId ? String(body.handshakeId) : undefined,
        peerUrl: String(body.peerUrl),
        peerName: body.peerName ? String(body.peerName) : String(body.peerUrl),
        proposedPrefix: String(body.proposedPrefix),
        callbackUrl: body.callbackUrl ? String(body.callbackUrl) : undefined,
        challengeNonce: body.challengeNonce ? String(body.challengeNonce) : undefined,
        requesterNote: body.requesterNote ? String(body.requesterNote) : "",
        requestedScopes: Array.isArray(body.requestedScopes) ? body.requestedScopes.map(String) : undefined,
        reviewUrlBase: `${getPublicUrl(c)}/wiki/Special:Federation`,
      });
      return c.json({ ok: true, handshake: { id: handshake.id, status: handshake.status } }, 202);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/federation/handshake/outbound", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db, new AdminNotifier(db, c.env, externalFetch));
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.targetPeerUrl) return c.json({ error: "targetPeerUrl is required" }, 400);
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const localPrefix = String(body.localPrefix || siteName.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "wiki");
    try {
      const res = await fed.sendOutboundHandshake({
        localPublicUrl: getPublicUrl(c),
        localSiteName: siteName,
        localPrefix,
        targetPeerUrl: String(body.targetPeerUrl),
        proposedPrefixForTarget: body.proposedPrefixForTarget ? String(body.proposedPrefixForTarget) : undefined,
        requestedScopes: Array.isArray(body.requestedScopes) ? body.requestedScopes.map(String) : undefined,
        note: body.note ? String(body.note) : "",
        fetchImpl: externalFetch,
        skipDiscovery: Boolean(body.skipDiscovery),
      });
      return c.json(res, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/federation/handshake/:id/approve", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const repo = new WikiRepository(db);
    const settings = await repo.getSettings();
    const fed = new FederationService(db);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    const siteName = c.env.WIKI_SITE_NAME || settings.site_name;
    const localPrefix = String(body.localPrefix || siteName.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "wiki");
    try {
      const res = await fed.approveHandshake({
        id: c.req.param("id"),
        adminUser: auth.username,
        localPublicUrl: getPublicUrl(c),
        localSiteName: siteName,
        localPrefix,
        grantedScopes: Array.isArray(body.grantedScopes) ? body.grantedScopes.map(String) : undefined,
        fetchImpl: externalFetch,
        skipCallback: Boolean(body.skipCallback),
      });
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/v1/federation/handshake/:id/reject", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    const updated = await fed.rejectHandshake(c.req.param("id"), auth.username);
    if (!updated) return c.json({ error: "Handshake not found" }, 404);
    return c.json({ handshake: updated });
  });

  app.post("/api/v1/federation/handshake/complete", async (c) => {
    const db = getDb(c.env);
    const fed = new FederationService(db);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    if (!body.handshakeId || !body.challengeNonce || !body.token) {
      return c.json({ error: "handshakeId, challengeNonce, and token are required" }, 400);
    }
    try {
      const peer = await fed.completeOutboundHandshake({
        handshakeId: String(body.handshakeId),
        challengeNonce: String(body.challengeNonce),
        peerUrl: String(body.peerUrl || ""),
        peerName: String(body.peerName || ""),
        peerPrefix: String(body.peerPrefix || ""),
        grantedScopes: Array.isArray(body.grantedScopes) ? body.grantedScopes.map(String) : undefined,
        token: String(body.token),
      });
      return c.json({ ok: true, peer });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get("/api/v1/federation/manifest", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const graphRepo = new GraphRepository(db);
    const fed = new FederationService(db);
    const settings = await repo.getSettings();
    // Accept either active peer bearer token or open manifest when no private flag is set
    const authHeader = c.req.header("authorization") || "";
    if (authHeader.toLowerCase().startsWith("bearer ")) {
      const tok = authHeader.slice(7).trim();
      const peer = await fed.verifyPeerToken(tok);
      const auth = await resolveAuth(c.req.raw, db, c.env);
      if (!peer && !isAdmin(auth)) {
        return c.json({ error: "Invalid federation peer token" }, 401);
      }
    }
    return c.json(await fed.buildLocalManifest(repo, graphRepo, getPublicUrl(c), c.env.WIKI_SITE_NAME || settings.site_name));
  });

  app.post("/api/v1/federation/peers/:slug/sync", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    try {
      return c.json(await fed.syncPeerManifest(c.req.param("slug"), externalFetch));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete("/api/v1/federation/peers/:slug", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const fed = new FederationService(db);
    const ok = await fed.revokePeer(c.req.param("slug"));
    if (!ok) return c.json({ error: "Peer not found" }, 404);
    return c.json({ ok: true });
  });

  app.get("/api/v1/admin/notifications", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const notifier = new AdminNotifier(db, c.env, externalFetch);
    const [notifications, unreadCount] = await Promise.all([notifier.list(), notifier.countUnread()]);
    return c.json({ notifications, unreadCount, tiers: notifier.configuredTiers() });
  });

  app.post("/api/v1/admin/notifications/:id/read", async (c) => {
    const db = getDb(c.env);
    const auth = await resolveAuth(c.req.raw, db, c.env);
    if (!isAdmin(auth)) return c.json({ error: "Admin required" }, 403);
    const notifier = new AdminNotifier(db, c.env, externalFetch);
    await notifier.markRead(Number(c.req.param("id")));
    return c.json({ ok: true });
  });

  app.post("/api/v1/files", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
    if (!canEdit(auth, settings.edit_policy)) return c.json({ error: "Authentication required" }, 401);
    const fd = await c.req.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) return c.json({ error: "Missing file field" }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      const saved = await storeMediaFile(db, c.env, {
        filename: String(fd.get("filename") || file.name),
        mimeType: file.type,
        bytes,
        description: String(fd.get("description") || ""),
        uploadedBy: auth.username,
      });
      return c.json(saved);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  // --- MediaWiki Action API (/w/api.php) ---
  app.all("/w/api.php", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const url = new URL(c.req.url);
    const action = url.searchParams.get("action") || "query";

    if (action === "query") {
      const meta = url.searchParams.get("meta");
      const list = url.searchParams.get("list");
      const query: Record<string, unknown> = {};
      if (meta === "siteinfo") {
        const settings = await repo.getSettings();
        const stats = await repo.getStats();
        query.general = { sitename: c.env.WIKI_SITE_NAME || settings.site_name, generator: "AntoraWiki 0.1.0 (MediaWiki-compatible)", base: getPublicUrl(c) };
        query.statistics = stats;
      }
      if (list === "allpages") {
        const pages = await repo.getAllPages({ prefix: url.searchParams.get("apprefix") || undefined, limit: 200 });
        query.allpages = pages.map((p) => ({ pageid: p.id, ns: p.namespace, title: p.full_title }));
      }
      if (list === "recentchanges") {
        const rc = await repo.getRecentChanges(50);
        query.recentchanges = rc.map((r) => ({ rcid: r.rev_id, title: r.full_title, user: r.author_name, comment: r.summary, timestamp: r.created_at }));
      }
      if (list === "search") {
        const s = await repo.unifiedSearch(url.searchParams.get("srsearch") || "", { scope: "wiki" });
        query.search = s.wiki.map((h) => ({ title: h.title, snippet: h.snippet }));
      }
      return c.json({ batchcomplete: "", query });
    }

    if (action === "parse") {
      const pageTitle = url.searchParams.get("page") || "Main_Page";
      const found = await repo.getPageByTitle(pageTitle);
      if (!found) return c.json({ error: { code: "missingtitle", info: `Page ${pageTitle} does not exist` } });
      return c.json({
        parse: {
          title: found.page.full_title,
          pageid: found.page.id,
          revid: found.page.latest_rev_id,
          text: { "*": found.page.rendered_html },
          categories: JSON.parse(found.page.categories_json || "[]"),
        },
      });
    }

    if (action === "edit" && c.req.method === "POST") {
      const [auth, settings] = await Promise.all([resolveAuth(c.req.raw, db, c.env), repo.getSettings()]);
      const access = getEditAccess(auth, settings.edit_policy);
      if (access === "denied") return c.json({ error: { code: "permissiondenied", info: "Auth required" } }, 401);
      const body = c.req.header("content-type")?.includes("json")
        ? ((await c.req.json()) as Record<string, string>)
        : ((await c.req.parseBody()) as Record<string, string>);
      const title = String(body.title || "");
      const text = String(body.text || "");
      const summary = String(body.summary || "");
      if (access === "pending") {
        const pending = await repo.createPendingEdit({
          title,
          content: text,
          summary,
          authorName: auth.username,
          authorId: auth.id,
          authorProvider: auth.provider || "oidc",
        });
        return c.json({ edit: { result: "PendingReview", pendingEditId: pending.id, title: pending.full_title } }, 202);
      }
      const saved = await repo.savePage({
        title,
        content: text,
        summary,
        authorName: auth.username,
        authorId: auth.id,
        sourceKind: auth.via === "bearer" || auth.via === "bootstrap" ? "agent" : "api",
      });
      return c.json({ edit: { result: "Success", pageid: saved.page.id, title: saved.page.full_title, newrevid: saved.revision.id } });
    }

    return c.json({ error: { code: "unknownaction", info: `Unsupported action: ${action}` } }, 400);
  });

  // --- /wiki/* HTML ROUTES ---
  app.get("/wiki/*", async (c) => {
    const db = getDb(c.env);
    const repo = new WikiRepository(db);
    const rawPath = c.req.path.replace(/^\/wiki\//, "");
    const decoded = decodeURIComponent(rawPath || "Main_Page");
    const parsed = parseTitle(decoded);

    // Special pages
    if (parsed.namespace === -1) {
      const specialName = parsed.title.toLowerCase();
      if (specialName === "recentchanges") {
        const rows = await repo.getRecentChanges(80);
        return c.html(await buildPageLayout(c, repo, { title: "Special:RecentChanges", canonicalPath: "/wiki/Special:RecentChanges", bodyHtml: renderRecentChanges(rows) }));
      }
      if (specialName === "allpages") {
        const ns = c.req.query("ns");
        const nsNum = ns !== undefined && ns !== "" ? Number(ns) : undefined;
        const pages = await repo.getAllPages({ namespace: nsNum, limit: 500 });
        return c.html(await buildPageLayout(c, repo, { title: "Special:AllPages", canonicalPath: "/wiki/Special:AllPages", bodyHtml: renderAllPages(pages, nsNum) }));
      }
      if (specialName === "categories") {
        const cats = await repo.listCategories();
        return c.html(await buildPageLayout(c, repo, { title: "Special:Categories", canonicalPath: "/wiki/Special:Categories", bodyHtml: renderCategories(cats) }));
      }
      if (specialName === "search") {
        const q = c.req.query("q") || "";
        const scope = (c.req.query("scope") as "all" | "wiki" | "docs") || "all";
        const res = await repo.unifiedSearch(q, { scope, limit: 30 });
        return c.html(await buildPageLayout(c, repo, { title: q ? `Search: ${q}` : "Special:Search", canonicalPath: "/wiki/Special:Search", bodyHtml: renderUnifiedSearch({ ...res, scope }) }));
      }
      if (specialName === "antorabridge") {
        const [manifests, pages, drifted] = await Promise.all([repo.getAntoraManifests(), repo.getAntoraPages(200), repo.getDriftedRefs()]);
        return c.html(await buildPageLayout(c, repo, { title: "Special:AntoraBridge", canonicalPath: "/wiki/Special:AntoraBridge", bodyHtml: renderAntoraBridge({ manifests, pages, drifted }) }));
      }
      if (specialName === "federation") {
        const fed = new FederationService(db);
        const notifier = new AdminNotifier(db, c.env, externalFetch);
        const auth = await resolveAuth(c.req.raw, db, c.env);
        const [peers, subscriptions, handshakes, notifications, webhookSubs, modelVersion] = await Promise.all([
          fed.listPeers(isAdmin(auth)),
          fed.listSubscriptions(false),
          isAdmin(auth) ? fed.listHandshakes() : Promise.resolve([]),
          isAdmin(auth) ? notifier.list(20) : Promise.resolve([]),
          isAdmin(auth) ? fed.listWebhookSubscribers() : Promise.resolve([]),
          fed.getCoreModelVersion(),
        ]);
        return c.html(
          await buildPageLayout(c, repo, {
            title: "Special:Federation",
            canonicalPath: "/wiki/Special:Federation",
            bodyHtml: renderFederationPage({
              descriptorUrl: `${getPublicUrl(c)}/.well-known/wiki-federation.json`,
              publicUrl: getPublicUrl(c),
              coreModelVersion: modelVersion,
              permissionlessCaps: PERMISSIONLESS_CAPABILITIES,
              approvalCaps: APPROVAL_CAPABILITIES,
              subscriptions,
              webhookCount: webhookSubs.length,
              peers,
              handshakes,
              notifications,
              tiers: notifier.configuredTiers(),
              isAdmin: isAdmin(auth),
            }),
          })
        );
      }
      if (specialName === "graph") {
        const graphRepo = new GraphRepository(db);
        const slices = await graphRepo.listSlices();
        const selected = c.req.query("slice") || slices[0]?.slug || "abstraction";
        const tree = await graphRepo.getSliceTree(selected);
        return c.html(
          await buildPageLayout(c, repo, {
            title: "Special:Graph",
            canonicalPath: "/wiki/Special:Graph",
            bodyHtml: renderGraphPage({ slices, selectedSlice: selected, tree }),
          })
        );
      }
      if (specialName === "pendingchanges") {
        const [rawItems, auth] = await Promise.all([
          repo.listPendingEdits(undefined, 80),
          resolveAuth(c.req.raw, db, c.env),
        ]);
        const items = await Promise.all(
          rawItems.map(async (it) => {
            const existing = await repo.getPageByTitle(it.full_title);
            const oldText = existing?.latestRevision?.raw_content || "";
            const diffHtml = renderDiffTable(computeDiff(oldText, it.proposed_content));
            return { ...it, diffHtml };
          })
        );
        return c.html(
          await buildPageLayout(c, repo, {
            title: "Special:PendingChanges",
            canonicalPath: "/wiki/Special:PendingChanges",
            bodyHtml: renderPendingChangesPage({
              items,
              canReview: canReviewPending(auth),
              flash: c.req.query("flash"),
            }),
          })
        );
      }
      if (specialName === "settings" || specialName === "backup") {
        const [settings, backups, tokens, auth, pendingCount] = await Promise.all([
          repo.getSettings(),
          repo.getBackupHistory(25),
          db.query<{ id: number; label: string; token_prefix: string; role: string; last_used_at: string | null; revoked_at: string | null }>("SELECT id, label, token_prefix, role, last_used_at, revoked_at FROM api_tokens ORDER BY id DESC"),
          resolveAuth(c.req.raw, db, c.env),
          repo.countPendingEdits().catch(() => 0),
        ]);
        return c.html(
          await buildPageLayout(c, repo, {
            title: "Special:Settings",
            canonicalPath: "/wiki/Special:Settings",
            bodyHtml: renderSettingsPage({
              settings,
              backups,
              tokens,
              auth,
              hasGitHubToken: Boolean(c.env.GITHUB_BACKUP_TOKEN),
              hasS3Creds: Boolean(c.env.S3_ACCESS_KEY_ID && c.env.S3_SECRET_ACCESS_KEY),
              themePreset: c.env.WIKI_THEME_PRESET || "devcentr",
              defaultUiSkin: String(settings.default_ui_skin || c.env.WIKI_DEFAULT_UI_SKIN || "modern").trim().toLowerCase() === "classic" ? "classic" : "modern",
              envBackupRepo: c.env.GITHUB_BACKUP_REPO || "",
              pendingCount,
              flash: c.req.query("flash"),
              newToken: c.req.query("newToken"),
            }),
          })
        );
      }
      if (specialName === "login") {
        const cnt = await db.first<{ c: number }>("SELECT COUNT(*) AS c FROM users");
        return c.html(
          await buildPageLayout(c, repo, {
            title: "Special:Login",
            canonicalPath: "/wiki/Special:Login",
            bodyHtml: renderLoginPage({
              hasUsers: Number(cnt?.c ?? 0) > 0,
              oidcEnabled: Boolean(c.env.OIDC_ISSUER && c.env.OIDC_CLIENT_ID),
              error: c.req.query("error"),
              notice: c.req.query("notice"),
              resetToken: c.req.query("token"),
            }),
          })
        );
      }
      if (specialName === "apisandbox") {
        return c.html(await buildPageLayout(c, repo, { title: "Special:ApiSandbox", canonicalPath: "/wiki/Special:ApiSandbox", bodyHtml: renderApiSandbox(getPublicUrl(c)) }));
      }
      if (specialName === "newpage") {
        return c.html(
          await buildPageLayout(c, repo, {
            title: "Special:NewPage",
            canonicalPath: "/wiki/Special:NewPage",
            bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading">Create a new page</h1></div><form method="get" action="/wiki/Special:GoEdit" style="margin-top:1rem;display:flex;gap:0.5rem;flex-wrap:wrap;"><input class="mw-input" name="title" placeholder="e.g., Reference:My_New_Page" aria-label="New page title" required style="flex:1 1 12rem;min-width:0;width:100%;" /><button class="hybrid-btn hybrid-btn-primary" type="submit">Start editing</button></form></article>`,
          })
        );
      }
      if (specialName === "goedit") {
        const t = c.req.query("title") || "Sandbox";
        return c.redirect(`${slugToHref(t)}?action=edit`, 302);
      }
      if (specialName === "whatlinkshere") {
        const target = c.req.query("target") || "Main_Page";
        const links = await repo.getBacklinks(parseTitle(target).slug);
        const list = links.map((l) => `<li><a href="${slugToHref(l.slug)}">${escapeHtml(l.full_title)}</a></li>`).join("");
        return c.html(await buildPageLayout(c, repo, { title: `What links here: ${target}`, canonicalPath: "/wiki/Special:WhatLinksHere", bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading">What links to ${escapeHtml(target.replace(/_/g, " "))}</h1></div><ul>${list || "<li>No pages link here.</li>"}</ul></article>` }));
      }
      if (specialName === "wantedpages") {
        const rows = await repo.getWantedPages(100);
        const list = rows.map((r) => `<li><a class="new" href="${slugToHref(r.target_slug)}">${escapeHtml(r.target_slug.replace(/_/g, " "))}</a> (${r.refs} link${r.refs === 1 ? "" : "s"})</li>`).join("");
        return c.html(await buildPageLayout(c, repo, { title: "Special:WantedPages", canonicalPath: "/wiki/Special:WantedPages", bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading">Special:WantedPages</h1></div><ol>${list || "<li>No wanted pages!</li>"}</ol></article>` }));
      }
      if (specialName === "statistics" || specialName === "version") {
        const stats = await repo.getStats();
        return c.html(await buildPageLayout(c, repo, { title: `Special:${parsed.title}`, canonicalPath: `/wiki/Special:${parsed.title}`, bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading">Special:${escapeHtml(parsed.title)}</h1></div><div class="mw-table-wrap"><table class="wikitable" style="margin-top:1rem;"><tbody><tr><th>Engine</th><td>Antora Wiki 0.1.0 (MediaWiki Vector 2022–inspired)</td></tr><tr><th>Storage</th><td>SQLite / Cloudflare D1 + FTS5 + Scheduled GitHub Backups</td></tr><tr><th>Total pages</th><td>${stats.totalPages}</td></tr><tr><th>Articles</th><td>${stats.articles}</td></tr><tr><th>Templates</th><td>${stats.templates}</td></tr><tr><th>Categories</th><td>${stats.categories}</td></tr><tr><th>Revisions</th><td>${stats.revisions}</td></tr><tr><th>Indexed Antora 3 pages</th><td>${stats.antoraPages}</td></tr><tr><th>Drifted references</th><td>${stats.driftedRefs}</td></tr></tbody></table></div></article>` }));
      }
      if (specialName === "random") {
        const pages = await repo.getAllPages({ namespace: 0, limit: 200 });
        const pick = pages[Math.floor(Math.random() * pages.length)];
        return c.redirect(pick ? slugToHref(pick.slug) : "/wiki/Main_Page", 302);
      }
      if (specialName === "files" || specialName === "export") {
        return c.html(await buildPageLayout(c, repo, { title: `Special:${parsed.title}`, canonicalPath: `/wiki/Special:${parsed.title}`, bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading">Special:${escapeHtml(parsed.title)}</h1></div><p><a class="hybrid-btn hybrid-btn-primary" href="/api/v1/backup/download">Download full JSON backup archive</a></p><p>Upload media via <code>POST /api/v1/files</code> (multipart form field <code>file</code>).</p></article>` }));
      }
      if (specialName === "movepage") {
        const from = c.req.query("from") || "";
        return c.html(await buildPageLayout(c, repo, { title: "Special:MovePage", canonicalPath: "/wiki/Special:MovePage", bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading">Move page</h1></div><p>Move pages programmatically via <code>POST /api/v1/pages/:title/move</code> or CLI <code>antora-wiki move "${escapeHtml(from)}" "New_Title"</code>.</p></article>` }));
      }
      return c.redirect("/wiki/Special:AllPages", 302);
    }

    // Category page lists members
    if (parsed.namespace === 14 && c.req.query("action") !== "edit") {
      const members = await repo.getCategoryMembers(parsed.title);
      const list = members.map((m) => `<li><a href="${slugToHref(m.slug)}">${escapeHtml(m.full_title)}</a></li>`).join("");
      const existing = await repo.getPageByTitle(parsed.fullTitle);
      const intro = existing?.page.rendered_html || "";
      return c.html(
        await buildPageLayout(c, repo, {
          title: parsed.fullTitle,
          canonicalPath: slugToHref(parsed.slug),
          currentSlug: parsed.slug,
          isContentPage: true,
          bodyHtml: `<article class="mw-body"><div class="vector-page-titlebar"><h1 class="firstHeading"><span class="mw-page-title-namespace">Category:</span>${escapeHtml(parsed.title)}</h1></div><div class="mw-parser-output">${intro}<h2>Pages in category &ldquo;${escapeHtml(parsed.title)}&rdquo;</h2><p>${members.length} page${members.length === 1 ? "" : "s"} in this category.</p><ul>${list || "<li>Empty category.</li>"}</ul></div></article>`,
        })
      );
    }

    const action = c.req.query("action") || "view";
    const [found, settings, auth] = await Promise.all([
      repo.getPageByTitle(parsed.fullTitle),
      repo.getSettings(),
      resolveAuth(c.req.raw, db, c.env),
    ]);
    const editAccess = getEditAccess(auth, settings.edit_policy);
    const editable = editAccess !== "denied";

    if (action === "edit") {
      const section = Number(c.req.query("section") || 0);
      const initialContent = found?.latestRevision
        ? section > 0
          ? extractSection(found.latestRevision.raw_content, section)
          : found.latestRevision.raw_content
        : "";
      const siteDefaultModel = (
        ["wikitext", "centrmark", "asciidoc", "markdown"].includes(settings.default_content_model)
          ? settings.default_content_model
          : "wikitext"
      ) as ContentModel;
      const initialModel: ContentModel = found
        ? found.page.content_model
        : parsed.namespace === 10
          ? "wikitext"
          : siteDefaultModel;
      const bodyHtml = renderEditorBody({
        title: parsed.fullTitle,
        initialContent,
        contentModel: initialModel,
        siteDefaultModel,
        metadata: extractPageMetadataFromRow(found?.page),
        baseRevId: found?.page.latest_rev_id ?? null,
        section,
        canEdit: editable,
        editAccess,
        isNew: !found,
      });
      return c.html(await buildPageLayout(c, repo, { title: `Editing ${parsed.fullTitle}`, canonicalPath: slugToHref(parsed.slug), currentSlug: parsed.slug, bodyHtml }));
    }

    if (!found) {
      return c.html(
        await buildPageLayout(c, repo, {
          title: parsed.fullTitle,
          canonicalPath: slugToHref(parsed.slug),
          bodyHtml: renderMissingPage(parsed.fullTitle, editable),
        }),
        404
      );
    }

    // Handle diff view
    const diffRevId = c.req.query("diff");
    if (diffRevId) {
      const oldRevId = c.req.query("oldid");
      const [newRev, oldRev] = await Promise.all([
        repo.getRevision(Number(diffRevId)),
        oldRevId ? repo.getRevision(Number(oldRevId)) : Promise.resolve(null),
      ]);
      if (newRev) {
        return c.html(await buildPageLayout(c, repo, { title: `Diff: ${found.page.full_title}`, canonicalPath: slugToHref(found.page.slug), bodyHtml: renderDiffBody(found.page, oldRev, newRev) }));
      }
    }

    if (action === "history") {
      const revs = await repo.getRevisions(found.page.id, 100);
      return c.html(await buildPageLayout(c, repo, { title: `History: ${found.page.full_title}`, canonicalPath: slugToHref(found.page.slug), bodyHtml: renderHistoryBody(found.page, revs) }));
    }

    // Follow redirect unless ?redirect=no
    if (found.page.is_redirect && found.page.redirect_target && c.req.query("redirect") !== "no") {
      return c.redirect(`${slugToHref(found.page.redirect_target)}?rdfrom=${encodeURIComponent(found.page.slug)}`, 302);
    }

    const [talkRow, subjRow, backlinks] = await Promise.all([
      repo.getPageBySlug(parseTitle(parsed.talkTitle).slug),
      repo.getPageBySlug(parseTitle(parsed.subjectTitle).slug),
      repo.getBacklinks(found.page.slug),
    ]);

    const toc = JSON.parse(found.page.rendered_toc_json || "[]");
    const styles = JSON.parse(found.page.rendered_styles_json || "[]");
    const bodyHtml = renderArticleBody({
      page: found.page,
      latestRev: found.latestRevision,
      talkExists: Boolean(talkRow),
      subjectExists: Boolean(subjRow),
      siteName: c.env.WIKI_SITE_NAME || settings.site_name,
      canEdit: editable,
      redirectedFrom: c.req.query("rdfrom") || null,
      backlinksCount: backlinks.length,
      antoraDocsUrl: c.env.HYBRID_DOCS_URL || settings.docs_base_url,
    });

    const origCredit = parseAuthorCredit(found.page.orig_author_json);
    const lastCredit = found.latestRevision
      ? {
          name: found.latestRevision.author_name,
          harness: found.latestRevision.agent_harness || undefined,
          model: found.latestRevision.agent_model || undefined,
        }
      : null;
    const kwList = (() => {
      try {
        return parseKeywords(JSON.parse(found.page.keywords_json || "[]"));
      } catch {
        return [];
      }
    })();

    return c.html(
      await buildPageLayout(c, repo, {
        title: found.page.full_title,
        canonicalPath: slugToHref(found.page.slug),
        currentSlug: found.page.slug,
        toc,
        pageStyles: styles,
        description: found.page.description || found.page.plain_text.slice(0, 155),
        isContentPage: true,
        isMainPage: found.page.slug === "Main_Page",
        pageMeta: {
          audience: found.page.audience || undefined,
          usageContext: found.page.usage_context || undefined,
          status: found.page.status || undefined,
          diataxis: found.page.diataxis || undefined,
          docType: found.page.doc_type || undefined,
          keywords: kwList,
          origAuthor: formatAuthorCredit(origCredit) || undefined,
          origAuthorName: origCredit?.name || undefined,
          lastAuthor: formatAuthorCredit(lastCredit) || undefined,
          lastAuthorName: lastCredit?.name || undefined,
          createdAt: found.page.orig_created_at || found.page.created_at || undefined,
          modifiedAt: found.page.updated_at || undefined,
          canonicalDocsUrl: found.page.canonical_docs_url || undefined,
        },
        breadcrumbs: [
          { name: "Home", url: "/wiki/Main_Page" },
          { name: found.page.full_title, url: slugToHref(found.page.slug) },
        ],
        bodyHtml,
      })
    );
  });

  return app;
}
