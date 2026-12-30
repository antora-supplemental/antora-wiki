import {
  type ContentModel,
  normalizePageMetadata,
  type PageContextMetadata,
  parseAuthorCredit,
  parseKeywords,
  parseTitle,
  renderContent,
  replaceSection,
  serializeAuthorCredit,
  type TocEntry,
} from "@antora-supplemental/wikitext-engine";
import type { DbAdapter, DbStatement } from "./adapter.js";

export interface PageRow {
  id: number;
  namespace: number;
  title: string;
  full_title: string;
  slug: string;
  content_model: ContentModel;
  is_redirect: number;
  redirect_target: string | null;
  is_protected: number;
  is_deleted: number;
  latest_rev_id: number | null;
  rendered_html: string;
  rendered_toc_json: string;
  rendered_styles_json: string;
  plain_text: string;
  categories_json: string;
  antora_refs_json: string;
  view_count: number;
  updated_at: string;
  created_at: string;
  description?: string;
  audience?: string;
  usage_context?: string;
  status?: string;
  diataxis?: string;
  doc_type?: string;
  keywords_json?: string;
  orig_author_json?: string;
  orig_created_at?: string;
  canonical_docs_url?: string;
}

export interface RevisionRow {
  id: number;
  page_id: number;
  parent_rev_id: number | null;
  content_model: ContentModel;
  raw_content: string;
  summary: string;
  author_name: string;
  author_id: number | null;
  source_kind: string;
  is_minor: number;
  size_bytes: number;
  size_delta: number;
  sha1: string;
  created_at: string;
  agent_harness?: string;
  agent_model?: string;
}

export interface AntoraManifestInput {
  manifestVersion: string;
  siteTitle?: string;
  siteUrl: string;
  antoraVersion?: string;
  pages: Array<{
    coord: string;
    component: string;
    version?: string;
    module?: string;
    pagePath: string;
    title: string;
    url: string;
    headings?: Array<{ id: string; text: string; level: number }>;
    bodyHtml?: string;
    sections?: Record<string, string>;
    plainText?: string;
  }>;
}

export const DEFAULT_SETTINGS: Record<string, string> = {
  site_name: "Antora Supplemental Wiki",
  docs_base_url: "https://docs.antora-supplemental.org",
  sticky_tables_default: "on",
  default_ui_skin: "modern",
  default_content_model: "wikitext",
  edit_policy: "auth-required",
  backup_schedule: "daily",
  backup_repo: "",
  backup_branch: "main",
  backup_path_prefix: "wiki-backup",
  last_backup_at: "",
  storage_backend: "db",
  s3_endpoint: "",
  s3_bucket: "",
  s3_region: "us-west-004",
  s3_public_base_url: "",
};

async function sha1Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function sanitizeFtsQuery(raw: string): string {
  const terms = raw
    .replace(/[^\p{L}\p{N}_\-:]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1)
    .slice(0, 8);
  if (!terms.length) return "";
  return terms.map((t) => `"${t.replace(/"/g, "")}"*`).join(" ");
}

export function extractPageMetadataFromRow(page: PageRow | null | undefined): PageContextMetadata {
  if (!page) return {};
  let keywords: string[] = [];
  if (page.keywords_json) {
    try {
      const parsed = JSON.parse(page.keywords_json);
      if (Array.isArray(parsed)) keywords = parseKeywords(parsed);
    } catch {
      keywords = parseKeywords(page.keywords_json);
    }
  }
  return normalizePageMetadata({
    description: page.description,
    audience: page.audience,
    usageContext: page.usage_context,
    status: page.status,
    diataxis: page.diataxis,
    docType: page.doc_type,
    keywords,
    origAuthor: parseAuthorCredit(page.orig_author_json) ?? undefined,
    origCreatedAt: page.orig_created_at,
    canonicalDocsUrl: page.canonical_docs_url,
  });
}

export class WikiRepository {
  private pageContextColsSupported: boolean | null = null;
  private pendingMetaColsSupported: boolean | null = null;

  constructor(private readonly db: DbAdapter) {}

  private async hasPageContextColumns(): Promise<boolean> {
    if (this.pageContextColsSupported !== null) return this.pageContextColsSupported;
    try {
      const cols = await this.db.query<{ name: string }>("PRAGMA table_info(pages)");
      this.pageContextColsSupported = cols.some((c) => c.name === "audience");
    } catch {
      this.pageContextColsSupported = false;
    }
    return this.pageContextColsSupported;
  }

  private async hasPendingMetaColumns(): Promise<boolean> {
    if (this.pendingMetaColsSupported !== null) return this.pendingMetaColsSupported;
    try {
      const cols = await this.db.query<{ name: string }>("PRAGMA table_info(pending_edits)");
      this.pendingMetaColsSupported = cols.some((c) => c.name === "metadata_json");
    } catch {
      this.pendingMetaColsSupported = false;
    }
    return this.pendingMetaColsSupported;
  }

  async getSettings(): Promise<Record<string, string>> {
    const rows = await this.db.query<{ key: string; value: string }>("SELECT key, value FROM wiki_settings");
    const out = { ...DEFAULT_SETTINGS };
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  async updateSettings(updates: Record<string, string>, actor = "admin"): Promise<Record<string, string>> {
    const stmts: DbStatement[] = [];
    const now = new Date().toISOString();
    for (const [key, value] of Object.entries(updates)) {
      if (!(key in DEFAULT_SETTINGS) && !key.startsWith("custom_")) continue;
      stmts.push({
        sql: "INSERT INTO wiki_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params: [key, String(value), now],
      });
    }
    stmts.push({
      sql: "INSERT INTO audit_logs (action, target, actor, source_kind, detail) VALUES (?, ?, ?, ?, ?)",
      params: ["settings.update", "wiki_settings", actor, "human", Object.keys(updates).join(", ")],
    });
    await this.db.batch(stmts);
    return this.getSettings();
  }

  async getStats(): Promise<{
    totalPages: number;
    articles: number;
    templates: number;
    categories: number;
    revisions: number;
    antoraPages: number;
    driftedRefs: number;
    users: number;
  }> {
    const [p, a, t, r, ap, dr, u] = await Promise.all([
      this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM pages WHERE is_deleted = 0"),
      this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM pages WHERE is_deleted = 0 AND is_redirect = 0 AND namespace IN (0, 100, 102, 104)"),
      this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM pages WHERE is_deleted = 0 AND namespace = 10"),
      this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM revisions"),
      this.db.first<{ c: number }>(
        "SELECT COUNT(*) AS c FROM antora_pages WHERE manifest_id = (SELECT id FROM antora_manifests WHERE is_active = 1 ORDER BY id DESC LIMIT 1)"
      ),
      this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM wiki_antora_refs WHERE status != 'resolved'"),
      this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM users"),
    ]);
    const cats = await this.db.first<{ c: number }>("SELECT COUNT(DISTINCT category_name) AS c FROM categorylinks");
    return {
      totalPages: Number(p?.c ?? 0),
      articles: Number(a?.c ?? 0),
      templates: Number(t?.c ?? 0),
      categories: Number(cats?.c ?? 0),
      revisions: Number(r?.c ?? 0),
      antoraPages: Number(ap?.c ?? 0),
      driftedRefs: Number(dr?.c ?? 0),
      users: Number(u?.c ?? 0),
    };
  }

  async getPageByTitle(rawTitle: string): Promise<{ page: PageRow; latestRevision: RevisionRow | null } | null> {
    const parsed = parseTitle(rawTitle);
    const page = await this.db.first<PageRow>(
      "SELECT * FROM pages WHERE slug = ? AND is_deleted = 0",
      [parsed.slug]
    );
    if (!page) return null;
    const latestRevision = page.latest_rev_id
      ? await this.db.first<RevisionRow>("SELECT * FROM revisions WHERE id = ?", [page.latest_rev_id])
      : null;
    return { page, latestRevision };
  }

  async getPageBySlug(slug: string): Promise<PageRow | null> {
    return this.db.first<PageRow>("SELECT * FROM pages WHERE slug = ? AND is_deleted = 0", [slug]);
  }

  async getAllTemplateBodies(): Promise<Map<string, string>> {
    const rows = await this.db.query<{ full_title: string; slug: string; raw_content: string }>(
      `SELECT p.full_title, p.slug, r.raw_content
       FROM pages p
       JOIN revisions r ON r.id = p.latest_rev_id
       WHERE p.is_deleted = 0 AND p.namespace = 10`
    );
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.full_title, row.raw_content);
      map.set(row.slug, row.raw_content);
    }
    return map;
  }

  async getAllExistingSlugs(): Promise<Set<string>> {
    const rows = await this.db.query<{ slug: string }>("SELECT slug FROM pages WHERE is_deleted = 0");
    return new Set(rows.map((r) => r.slug));
  }

  async getActiveAntoraMap(): Promise<{
    manifest: { id: number; manifest_version: string; site_title: string; site_url: string; ingested_at: string } | null;
    byCoord: Map<string, { coord: string; title: string; url: string; body_html: string; sections: Record<string, string> }>;
  }> {
    const manifest = await this.db.first<{
      id: number;
      manifest_version: string;
      site_title: string;
      site_url: string;
      ingested_at: string;
    }>("SELECT id, manifest_version, site_title, site_url, ingested_at FROM antora_manifests WHERE is_active = 1 ORDER BY id DESC LIMIT 1");
    const byCoord = new Map<string, { coord: string; title: string; url: string; body_html: string; sections: Record<string, string> }>();
    if (!manifest) return { manifest: null, byCoord };
    const rows = await this.db.query<{
      coord: string;
      title: string;
      url: string;
      body_html: string;
      sections_json: string;
    }>("SELECT coord, title, url, body_html, sections_json FROM antora_pages WHERE manifest_id = ?", [manifest.id]);
    for (const r of rows) {
      let sections: Record<string, string> = {};
      try {
        sections = JSON.parse(r.sections_json || "{}");
      } catch {
        sections = {};
      }
      byCoord.set(r.coord, { coord: r.coord, title: r.title, url: r.url, body_html: r.body_html, sections });
      // Also allow versionless lookup (component:module:page)
      const atIdx = r.coord.indexOf("@");
      if (atIdx >= 0) {
        const short = r.coord.slice(atIdx + 1);
        if (!byCoord.has(short)) {
          byCoord.set(short, { coord: r.coord, title: r.title, url: r.url, body_html: r.body_html, sections });
        }
      }
    }
    return { manifest, byCoord };
  }

  async renderPreview(opts: {
    title: string;
    rawContent: string;
    contentModel: ContentModel;
    authorName?: string;
    revisionId?: number;
  }) {
    const [settings, templates, existingSlugs, antora, stats] = await Promise.all([
      this.getSettings(),
      this.getAllTemplateBodies(),
      this.getAllExistingSlugs(),
      this.getActiveAntoraMap(),
      this.getStats(),
    ]);

    const res = renderContent(opts.rawContent, opts.contentModel, {
      title: opts.title,
      siteName: settings.site_name,
      docsBaseUrl: antora.manifest?.site_url || settings.docs_base_url,
      revisionId: opts.revisionId ?? 0,
      revisionUser: opts.authorName || "Preview",
      revisionTimestamp: new Date().toISOString(),
      numberOfPages: stats.totalPages,
      numberOfArticles: stats.articles,
      stickyTablesDefault: settings.sticky_tables_default !== "off",
      pageExists: (s) => existingSlugs.has(parseTitle(s).slug),
      getTemplate: (t) => templates.get(t) ?? templates.get(t.replace(/ /g, "_")) ?? null,
      resolveAntoraDoc: (coord) => {
        const hit = antora.byCoord.get(coord) ?? antora.byCoord.get(coord.split("#")[0]);
        if (!hit) return { url: `${settings.docs_base_url}/`, title: coord, missing: true };
        const hash = coord.includes("#") ? "#" + coord.split("#")[1] : "";
        return { url: `${hit.url}${hash}`, title: hit.title, missing: false };
      },
      resolveAntoraFragment: (coord, section) => {
        const baseCoord = coord.split("#")[0];
        const secKey = section || coord.split("#")[1];
        const hit = antora.byCoord.get(baseCoord);
        if (!hit) {
          return { coord, title: baseCoord, url: settings.docs_base_url, html: "", missing: true };
        }
        const html = secKey && hit.sections[secKey] ? hit.sections[secKey] : hit.body_html;
        const drifted = Boolean(secKey && !hit.sections[secKey]);
        return {
          coord: secKey ? `${hit.coord}#${secKey}` : hit.coord,
          title: hit.title,
          url: secKey ? `${hit.url}#${secKey}` : hit.url,
          html,
          manifestVersion: antora.manifest?.manifest_version,
          drifted,
          missing: false,
        };
      },
      fileUrl: (fname) => `/files/${encodeURIComponent(fname.replace(/ /g, "_"))}`,
      signatureUser: opts.authorName,
    });
    return { result: res, antora };
  }

  async savePage(input: {
    title: string;
    content: string;
    contentModel?: ContentModel;
    summary?: string;
    authorName?: string;
    authorId?: number | null;
    sourceKind?: "human" | "agent" | "cli" | "api" | "seed" | "import";
    isMinor?: boolean;
    baseRevId?: number | null;
    section?: number;
    skipReRenderDependents?: boolean;
    metadata?: PageContextMetadata;
    agentHarness?: string;
    agentModel?: string;
  }): Promise<{ page: PageRow; revision: RevisionRow; conflict?: boolean }> {
    const parsed = parseTitle(input.title);
    const existing = await this.getPageByTitle(parsed.fullTitle);
    const contentModel: ContentModel = input.contentModel ?? existing?.page.content_model ?? "wikitext";

    // Optimistic concurrency check
    if (
      existing &&
      input.baseRevId !== undefined &&
      input.baseRevId !== null &&
      existing.page.latest_rev_id !== null &&
      Number(input.baseRevId) !== Number(existing.page.latest_rev_id)
    ) {
      return { page: existing.page, revision: existing.latestRevision!, conflict: true };
    }

    let finalContent = input.content;
    if (input.section && input.section > 0 && existing?.latestRevision) {
      finalContent = replaceSection(existing.latestRevision.raw_content, input.section, input.content);
    }

    const sizeBytes = new TextEncoder().encode(finalContent).length;
    const prevBytes = existing?.latestRevision?.size_bytes ?? 0;
    const sizeDelta = sizeBytes - prevBytes;
    const sha1 = await sha1Hex(finalContent);
    const now = new Date().toISOString();

    const { result: rendered, antora } = await this.renderPreview({
      title: parsed.fullTitle,
      rawContent: finalContent,
      contentModel,
      authorName: input.authorName || "Anonymous",
    });

    const hasMetaCols = await this.hasPageContextColumns();
    const existingMeta = extractPageMetadataFromRow(existing?.page);
    const markupMeta = rendered.metadata || {};
    const inMeta = input.metadata;

    const pickEditableStr = (explicitVal: string | undefined, markupVal: string | undefined, existingVal: string | undefined): string => {
      if (explicitVal !== undefined) return explicitVal.trim();
      if (markupVal !== undefined && markupVal.trim()) return markupVal.trim();
      return (existingVal || "").trim();
    };

    const mergedDescription = pickEditableStr(inMeta?.description, markupMeta.description, existingMeta.description);
    const mergedAudience = pickEditableStr(inMeta?.audience, markupMeta.audience, existingMeta.audience);
    const mergedUsageContext = pickEditableStr(inMeta?.usageContext, markupMeta.usageContext, existingMeta.usageContext);
    const mergedStatus = pickEditableStr(inMeta?.status, markupMeta.status, existingMeta.status);
    const mergedDiataxis = pickEditableStr(inMeta?.diataxis, markupMeta.diataxis, existingMeta.diataxis);
    const mergedDocType = pickEditableStr(inMeta?.docType, markupMeta.docType, existingMeta.docType);
    const mergedCanonicalDocsUrl = pickEditableStr(
      inMeta?.canonicalDocsUrl,
      markupMeta.canonicalDocsUrl,
      existingMeta.canonicalDocsUrl
    );
    const mergedKeywords =
      inMeta?.keywords !== undefined
        ? parseKeywords(inMeta.keywords)
        : markupMeta.keywords && markupMeta.keywords.length > 0
          ? parseKeywords(markupMeta.keywords)
          : existingMeta.keywords || [];

    const resolvedHarness = (input.agentHarness ?? markupMeta.lastAuthor?.harness ?? "").trim();
    const resolvedModel = (input.agentModel ?? markupMeta.lastAuthor?.model ?? "").trim();

    // Immutable original attribution: never overwrite once stored
    const existingOrigAuthor = (existing?.page.orig_author_json || "").trim();
    const origAuthorJson = existingOrigAuthor
      ? existingOrigAuthor
      : serializeAuthorCredit(
          inMeta?.origAuthor ??
            markupMeta.origAuthor ?? {
              name: input.authorName || "Anonymous",
              ...(resolvedHarness ? { harness: resolvedHarness } : {}),
              ...(resolvedModel ? { model: resolvedModel } : {}),
            }
        );

    const existingOrigCreated = (existing?.page.orig_created_at || "").trim();
    const origCreatedAt = existingOrigCreated
      ? existingOrigCreated
      : (inMeta?.origCreatedAt || markupMeta.origCreatedAt || existing?.page.created_at || now).trim();

    let pageId: number;
    if (existing) {
      pageId = existing.page.id;
    } else {
      const ins = await this.db.execute(
        `INSERT INTO pages (namespace, title, full_title, slug, content_model, is_redirect, redirect_target, rendered_html, rendered_toc_json, rendered_styles_json, plain_text, categories_json, antora_refs_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          parsed.namespace,
          parsed.title,
          parsed.fullTitle,
          parsed.slug,
          contentModel,
          rendered.redirectTarget ? 1 : 0,
          rendered.redirectTarget,
          rendered.html,
          JSON.stringify(rendered.toc),
          JSON.stringify(rendered.styles),
          rendered.plainText,
          JSON.stringify(rendered.categories),
          JSON.stringify(rendered.antoraRefs),
          now,
          now,
        ]
      );
      pageId = ins.lastInsertRowid;
    }

    const revIns = hasMetaCols
      ? await this.db.execute(
          `INSERT INTO revisions (page_id, parent_rev_id, content_model, raw_content, summary, author_name, author_id, source_kind, is_minor, size_bytes, size_delta, sha1, created_at, agent_harness, agent_model)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            pageId,
            existing?.page.latest_rev_id ?? null,
            contentModel,
            finalContent,
            (input.summary || "").slice(0, 500),
            input.authorName || "Anonymous",
            input.authorId ?? null,
            input.sourceKind || "human",
            input.isMinor ? 1 : 0,
            sizeBytes,
            sizeDelta,
            sha1,
            now,
            resolvedHarness,
            resolvedModel,
          ]
        )
      : await this.db.execute(
          `INSERT INTO revisions (page_id, parent_rev_id, content_model, raw_content, summary, author_name, author_id, source_kind, is_minor, size_bytes, size_delta, sha1, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            pageId,
            existing?.page.latest_rev_id ?? null,
            contentModel,
            finalContent,
            (input.summary || "").slice(0, 500),
            input.authorName || "Anonymous",
            input.authorId ?? null,
            input.sourceKind || "human",
            input.isMinor ? 1 : 0,
            sizeBytes,
            sizeDelta,
            sha1,
            now,
          ]
        );
    const revId = revIns.lastInsertRowid;

    const ftsCats = [...rendered.categories, ...mergedKeywords].join(" ");
    const stmts: DbStatement[] = [
      hasMetaCols
        ? {
            sql: `UPDATE pages SET
                    namespace = ?, title = ?, full_title = ?, content_model = ?,
                    is_redirect = ?, redirect_target = ?, latest_rev_id = ?,
                    rendered_html = ?, rendered_toc_json = ?, rendered_styles_json = ?,
                    plain_text = ?, categories_json = ?, antora_refs_json = ?, updated_at = ?,
                    description = ?, audience = ?, usage_context = ?, status = ?,
                    diataxis = ?, doc_type = ?, keywords_json = ?,
                    orig_author_json = ?, orig_created_at = ?, canonical_docs_url = ?
                  WHERE id = ?`,
            params: [
              parsed.namespace,
              parsed.title,
              parsed.fullTitle,
              contentModel,
              rendered.redirectTarget ? 1 : 0,
              rendered.redirectTarget,
              revId,
              rendered.html,
              JSON.stringify(rendered.toc),
              JSON.stringify(rendered.styles),
              rendered.plainText,
              JSON.stringify(rendered.categories),
              JSON.stringify(rendered.antoraRefs),
              now,
              mergedDescription,
              mergedAudience,
              mergedUsageContext,
              mergedStatus,
              mergedDiataxis,
              mergedDocType,
              JSON.stringify(mergedKeywords),
              origAuthorJson,
              origCreatedAt,
              mergedCanonicalDocsUrl,
              pageId,
            ],
          }
        : {
            sql: `UPDATE pages SET
                    namespace = ?, title = ?, full_title = ?, content_model = ?,
                    is_redirect = ?, redirect_target = ?, latest_rev_id = ?,
                    rendered_html = ?, rendered_toc_json = ?, rendered_styles_json = ?,
                    plain_text = ?, categories_json = ?, antora_refs_json = ?, updated_at = ?
                  WHERE id = ?`,
            params: [
              parsed.namespace,
              parsed.title,
              parsed.fullTitle,
              contentModel,
              rendered.redirectTarget ? 1 : 0,
              rendered.redirectTarget,
              revId,
              rendered.html,
              JSON.stringify(rendered.toc),
              JSON.stringify(rendered.styles),
              rendered.plainText,
              JSON.stringify(rendered.categories),
              JSON.stringify(rendered.antoraRefs),
              now,
              pageId,
            ],
          },
      { sql: "DELETE FROM pagelinks WHERE from_page_id = ?", params: [pageId] },
      { sql: "DELETE FROM categorylinks WHERE page_id = ?", params: [pageId] },
      { sql: "DELETE FROM templatelinks WHERE from_page_id = ?", params: [pageId] },
      { sql: "DELETE FROM wiki_antora_refs WHERE page_id = ?", params: [pageId] },
      { sql: "DELETE FROM pages_fts WHERE slug = ?", params: [parsed.slug] },
      {
        sql: "INSERT INTO pages_fts (slug, title, namespace, categories, body) VALUES (?, ?, ?, ?, ?)",
        params: [parsed.slug, parsed.fullTitle, String(parsed.namespace), ftsCats, rendered.plainText],
      },
    ];

    for (const target of rendered.links) {
      stmts.push({
        sql: "INSERT OR IGNORE INTO pagelinks (from_page_id, target_slug) VALUES (?, ?)",
        params: [pageId, target],
      });
    }
    for (const cat of rendered.categories) {
      stmts.push({
        sql: "INSERT OR IGNORE INTO categorylinks (page_id, category_name) VALUES (?, ?)",
        params: [pageId, cat],
      });
    }
    for (const tpl of rendered.templates) {
      stmts.push({
        sql: "INSERT OR IGNORE INTO templatelinks (from_page_id, template_title) VALUES (?, ?)",
        params: [pageId, tpl],
      });
    }
    for (const ref of rendered.antoraRefs) {
      const base = ref.coord.split("#")[0];
      const hit = antora.byCoord.get(base);
      const sec = ref.section || ref.coord.split("#")[1] || "";
      const secHit = !sec || Boolean(hit?.sections[sec] || hit?.sections["_" + sec.replace(/-/g, "_")]);
      const status = !hit ? "missing" : !secHit ? "drifted" : "resolved";
      stmts.push({
        sql: "INSERT OR REPLACE INTO wiki_antora_refs (page_id, doc_coord, section, kind, status) VALUES (?, ?, ?, ?, ?)",
        params: [pageId, base, sec, ref.kind, status],
      });
    }

    if (input.sourceKind !== "seed") {
      stmts.push({
        sql: "INSERT INTO audit_logs (action, target, actor, source_kind, detail) VALUES (?, ?, ?, ?, ?)",
        params: [existing ? "page.edit" : "page.create", parsed.fullTitle, input.authorName || "Anonymous", input.sourceKind || "human", input.summary || ""],
      });
    }

    await this.db.batch(stmts);

    // If a template was updated, re-render dependent pages (bounded)
    if (parsed.namespace === 10 && !input.skipReRenderDependents) {
      const deps = await this.db.query<{ page_id: number }>(
        "SELECT from_page_id AS page_id FROM templatelinks WHERE template_title = ? LIMIT 30",
        [parsed.fullTitle]
      );
      for (const dep of deps) {
        const dp = await this.db.first<PageRow>("SELECT * FROM pages WHERE id = ? AND is_deleted = 0", [dep.page_id]);
        if (!dp || !dp.latest_rev_id) continue;
        const dr = await this.db.first<RevisionRow>("SELECT * FROM revisions WHERE id = ?", [dp.latest_rev_id]);
        if (!dr) continue;
        const { result: rr } = await this.renderPreview({
          title: dp.full_title,
          rawContent: dr.raw_content,
          contentModel: dp.content_model,
        });
        await this.db.execute(
          "UPDATE pages SET rendered_html = ?, rendered_toc_json = ?, plain_text = ?, updated_at = ? WHERE id = ?",
          [rr.html, JSON.stringify(rr.toc), rr.plainText, now, dp.id]
        );
      }
    }

    const updated = await this.db.first<PageRow>("SELECT * FROM pages WHERE id = ?", [pageId]);
    const rev = await this.db.first<RevisionRow>("SELECT * FROM revisions WHERE id = ?", [revId]);
    if (input.sourceKind !== "seed") {
      await this.emitChangeEvent(existing ? "page.updated" : "page.created", pageId, parsed.slug, "", parsed.fullTitle, input.summary || "");
    }
    return { page: updated!, revision: rev! };
  }

  private async emitChangeEvent(eventType: string, pageId: number, slug: string, oldSlug: string, title: string, summary: string): Promise<void> {
    try {
      const ident = await this.db.first<{ page_uuid: string; previous_slugs_json: string }>(
        "SELECT page_uuid, previous_slugs_json FROM page_identities WHERE page_id = ?",
        [pageId]
      );
      let pageUuid = ident?.page_uuid || "";
      if (!pageUuid) {
        pageUuid = crypto.randomUUID();
        await this.db.execute(
          "INSERT OR IGNORE INTO page_identities (page_id, page_uuid, previous_slugs_json, updated_at) VALUES (?, ?, '[]', ?)",
          [pageId, pageUuid, new Date().toISOString()]
        );
      }
      if (oldSlug) {
        const prev = (() => {
          try {
            return JSON.parse(ident?.previous_slugs_json || "[]") as string[];
          } catch {
            return [];
          }
        })();
        if (!prev.includes(oldSlug)) prev.push(oldSlug);
        await this.db.execute(
          "UPDATE page_identities SET previous_slugs_json = ?, updated_at = ? WHERE page_id = ?",
          [JSON.stringify(prev), new Date().toISOString(), pageId]
        );
      }
      const verRow = await this.db.first<{ value: string }>("SELECT value FROM wiki_settings WHERE key = 'core_model_version'");
      await this.db.execute(
        `INSERT INTO entity_change_events (event_uuid, event_type, entity_uuid, slug, old_slug, title, summary, model_version, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', ?)`,
        [crypto.randomUUID(), eventType, pageUuid, slug, oldSlug, title, summary, verRow?.value || "1.0.0", new Date().toISOString()]
      );
    } catch {
      // Safe no-op when migration 0004 is not yet loaded in minimal unit tests
    }
  }

  async movePage(fromTitle: string, toTitle: string, leaveRedirect = true, actor = "Anonymous", summary = ""): Promise<{ moved: boolean; fromSlug: string; toSlug: string }> {
    const fromP = parseTitle(fromTitle);
    const toP = parseTitle(toTitle);
    const existing = await this.getPageByTitle(fromP.fullTitle);
    if (!existing) return { moved: false, fromSlug: fromP.slug, toSlug: toP.slug };
    const conflict = await this.getPageBySlug(toP.slug);
    if (conflict) throw new Error(`Target page "${toP.fullTitle}" already exists`);

    const now = new Date().toISOString();
    await this.db.batch([
      {
        sql: "UPDATE pages SET namespace = ?, title = ?, full_title = ?, slug = ?, updated_at = ? WHERE id = ?",
        params: [toP.namespace, toP.title, toP.fullTitle, toP.slug, now, existing.page.id],
      },
      { sql: "DELETE FROM pages_fts WHERE slug = ?", params: [fromP.slug] },
      {
        sql: "INSERT INTO pages_fts (slug, title, namespace, categories, body) VALUES (?, ?, ?, ?, ?)",
        params: [toP.slug, toP.fullTitle, String(toP.namespace), "", existing.page.plain_text],
      },
      {
        sql: "INSERT INTO audit_logs (action, target, actor, source_kind, detail) VALUES (?, ?, ?, ?, ?)",
        params: ["page.move", `${fromP.fullTitle} -> ${toP.fullTitle}`, actor, "human", summary],
      },
    ]);

    await this.emitChangeEvent("page.renamed", existing.page.id, toP.slug, fromP.slug, toP.fullTitle, summary || `Renamed from ${fromP.slug} to ${toP.slug}`);

    if (leaveRedirect) {
      await this.savePage({
        title: fromP.fullTitle,
        content: `#REDIRECT [[${toP.fullTitle}]]`,
        summary: summary || `Moved page to [[${toP.fullTitle}]]`,
        authorName: actor,
        sourceKind: "api",
        skipReRenderDependents: true,
      });
    }
    return { moved: true, fromSlug: fromP.slug, toSlug: toP.slug };
  }

  async deletePage(title: string, actor = "Anonymous", reason = ""): Promise<boolean> {
    const parsed = parseTitle(title);
    const existing = await this.getPageBySlug(parsed.slug);
    if (!existing) return false;
    await this.db.batch([
      { sql: "UPDATE pages SET is_deleted = 1, updated_at = ? WHERE id = ?", params: [new Date().toISOString(), existing.id] },
      { sql: "DELETE FROM pages_fts WHERE slug = ?", params: [parsed.slug] },
      {
        sql: "INSERT INTO audit_logs (action, target, actor, source_kind, detail) VALUES (?, ?, ?, ?, ?)",
        params: ["page.delete", parsed.fullTitle, actor, "human", reason],
      },
    ]);
    await this.emitChangeEvent("page.deleted", existing.id, parsed.slug, "", parsed.fullTitle, reason || "Deleted");
    return true;
  }

  async getRevisions(pageId: number, limit = 50): Promise<RevisionRow[]> {
    return this.db.query<RevisionRow>(
      "SELECT * FROM revisions WHERE page_id = ? ORDER BY id DESC LIMIT ?",
      [pageId, limit]
    );
  }

  async getRevision(revId: number): Promise<RevisionRow | null> {
    return this.db.first<RevisionRow>("SELECT * FROM revisions WHERE id = ?", [revId]);
  }

  async getRecentChanges(limit = 50): Promise<
    Array<{
      rev_id: number;
      full_title: string;
      slug: string;
      namespace: number;
      author_name: string;
      source_kind: string;
      summary: string;
      size_delta: number;
      is_minor: number;
      created_at: string;
    }>
  > {
    return this.db.query(
      `SELECT r.id AS rev_id, p.full_title, p.slug, p.namespace, r.author_name, r.source_kind, r.summary, r.size_delta, r.is_minor, r.created_at
       FROM revisions r
       JOIN pages p ON p.id = r.page_id
       WHERE p.is_deleted = 0
       ORDER BY r.id DESC
       LIMIT ?`,
      [limit]
    );
  }

  async getAllPages(opts?: { namespace?: number; prefix?: string; limit?: number }): Promise<
    Array<{ id: number; namespace: number; full_title: string; slug: string; content_model: string; is_redirect: number; updated_at: string }>
  > {
    const conds = ["is_deleted = 0"];
    const params: unknown[] = [];
    if (opts?.namespace !== undefined && Number.isFinite(opts.namespace)) {
      conds.push("namespace = ?");
      params.push(opts.namespace);
    }
    if (opts?.prefix) {
      conds.push("full_title LIKE ?");
      params.push(`${opts.prefix}%`);
    }
    params.push(opts?.limit ?? 500);
    return this.db.query(
      `SELECT id, namespace, full_title, slug, content_model, is_redirect, updated_at
       FROM pages WHERE ${conds.join(" AND ")} ORDER BY namespace ASC, full_title ASC LIMIT ?`,
      params
    );
  }

  async getBacklinks(slug: string): Promise<Array<{ full_title: string; slug: string; namespace: number }>> {
    return this.db.query(
      `SELECT p.full_title, p.slug, p.namespace
       FROM pagelinks l
       JOIN pages p ON p.id = l.from_page_id
       WHERE l.target_slug = ? AND p.is_deleted = 0
       ORDER BY p.full_title ASC`,
      [slug]
    );
  }

  async getWantedPages(limit = 50): Promise<Array<{ target_slug: string; refs: number }>> {
    return this.db.query(
      `SELECT l.target_slug, COUNT(*) AS refs
       FROM pagelinks l
       LEFT JOIN pages p ON p.slug = l.target_slug AND p.is_deleted = 0
       WHERE p.id IS NULL AND l.target_slug NOT LIKE 'Template:%'
       GROUP BY l.target_slug
       ORDER BY refs DESC, l.target_slug ASC
       LIMIT ?`,
      [limit]
    );
  }

  async getOrphanedPages(limit = 50): Promise<Array<{ full_title: string; slug: string }>> {
    return this.db.query(
      `SELECT p.full_title, p.slug
       FROM pages p
       LEFT JOIN pagelinks l ON l.target_slug = p.slug
       WHERE p.is_deleted = 0 AND p.is_redirect = 0 AND p.namespace = 0 AND p.slug != 'Main_Page' AND l.target_slug IS NULL
       ORDER BY p.full_title ASC
       LIMIT ?`,
      [limit]
    );
  }

  async listCategories(): Promise<Array<{ category_name: string; count: number }>> {
    return this.db.query(
      `SELECT c.category_name, COUNT(*) AS count
       FROM categorylinks c
       JOIN pages p ON p.id = c.page_id AND p.is_deleted = 0
       GROUP BY c.category_name
       ORDER BY count DESC, c.category_name ASC`
    );
  }

  async getCategoryMembers(categoryName: string): Promise<Array<{ full_title: string; slug: string; namespace: number }>> {
    return this.db.query(
      `SELECT p.full_title, p.slug, p.namespace
       FROM categorylinks c
       JOIN pages p ON p.id = c.page_id AND p.is_deleted = 0
       WHERE lower(c.category_name) = lower(?)
       ORDER BY p.full_title ASC`,
      [categoryName.replace(/_/g, " ")]
    );
  }

  async getSlugRegistry(): Promise<{
    generatedAt: string;
    pages: Array<{ slug: string; title: string; namespace: number; redirectTarget: string | null }>;
  }> {
    const rows = await this.db.query<{
      slug: string;
      full_title: string;
      namespace: number;
      redirect_target: string | null;
    }>("SELECT slug, full_title, namespace, redirect_target FROM pages WHERE is_deleted = 0 ORDER BY slug ASC");
    return {
      generatedAt: new Date().toISOString(),
      pages: rows.map((r) => ({
        slug: r.slug,
        title: r.full_title,
        namespace: r.namespace,
        redirectTarget: r.redirect_target,
      })),
    };
  }

  async unifiedSearch(
    rawQuery: string,
    opts?: { scope?: "all" | "wiki" | "docs"; limit?: number }
  ): Promise<{
    query: string;
    wiki: Array<{ slug: string; title: string; namespace: number; snippet: string }>;
    docs: Array<{ coord: string; title: string; component: string; url: string; snippet: string }>;
  }> {
    const scope = opts?.scope ?? "all";
    const limit = Math.min(50, opts?.limit ?? 15);
    const ftsQ = sanitizeFtsQuery(rawQuery);
    const likeQ = `%${rawQuery.trim()}%`;

    let wiki: Array<{ slug: string; title: string; namespace: number; snippet: string }> = [];
    let docs: Array<{ coord: string; title: string; component: string; url: string; snippet: string }> = [];

    if ((scope === "all" || scope === "wiki") && rawQuery.trim()) {
      try {
        if (ftsQ) {
          const rows = await this.db.query<{ slug: string; title: string; namespace: string; snippet: string }>(
            `SELECT slug, title, namespace, snippet(pages_fts, 4, '', '', '…', 22) AS snippet
             FROM pages_fts WHERE pages_fts MATCH ? ORDER BY rank LIMIT ?`,
            [ftsQ, limit]
          );
          wiki = rows.map((r) => ({
            slug: r.slug,
            title: r.title,
            namespace: Number(r.namespace),
            snippet: r.snippet || "",
          }));
        }
      } catch {
        const rows = await this.db.query<{ slug: string; full_title: string; namespace: number; plain_text: string }>(
          "SELECT slug, full_title, namespace, plain_text FROM pages WHERE is_deleted = 0 AND (full_title LIKE ? OR plain_text LIKE ?) LIMIT ?",
          [likeQ, likeQ, limit]
        );
        wiki = rows.map((r) => ({
          slug: r.slug,
          title: r.full_title,
          namespace: r.namespace,
          snippet: r.plain_text.slice(0, 140),
        }));
      }
    }

    if ((scope === "all" || scope === "docs") && rawQuery.trim()) {
      try {
        if (ftsQ) {
          docs = await this.db.query(
            `SELECT coord, title, component, url, snippet(antora_pages_fts, 4, '', '', '…', 22) AS snippet
             FROM antora_pages_fts WHERE antora_pages_fts MATCH ? ORDER BY rank LIMIT ?`,
            [ftsQ, limit]
          );
        }
      } catch {
        docs = await this.db.query(
          `SELECT coord, title, component, url, substr(plain_text, 1, 140) AS snippet
           FROM antora_pages WHERE manifest_id = (SELECT id FROM antora_manifests WHERE is_active = 1 ORDER BY id DESC LIMIT 1)
           AND (title LIKE ? OR plain_text LIKE ? OR coord LIKE ?) LIMIT ?`,
          [likeQ, likeQ, likeQ, limit]
        );
      }
    }

    return { query: rawQuery, wiki, docs };
  }

  async ingestAntoraManifest(manifest: AntoraManifestInput, actor = "antora-bridge"): Promise<{
    manifestId: number;
    manifestVersion: string;
    pageCount: number;
    driftedRefs: Array<{ page_slug: string; doc_coord: string; section: string; status: string }>;
  }> {
    const now = new Date().toISOString();
    await this.db.execute("UPDATE antora_manifests SET is_active = 0 WHERE is_active = 1");
    await this.db.execute(
      `INSERT INTO antora_manifests (manifest_version, site_title, site_url, antora_version, page_count, is_active, ingested_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT(manifest_version) DO UPDATE SET
         site_title = excluded.site_title,
         site_url = excluded.site_url,
         page_count = excluded.page_count,
         is_active = 1,
         ingested_at = excluded.ingested_at`,
      [
        manifest.manifestVersion,
        manifest.siteTitle || "Antora Docs",
        manifest.siteUrl,
        manifest.antoraVersion || "3.1.x",
        manifest.pages.length,
        now,
      ]
    );
    const mRow = await this.db.first<{ id: number }>(
      "SELECT id FROM antora_manifests WHERE manifest_version = ?",
      [manifest.manifestVersion]
    );
    const manifestId = mRow!.id;

    const stmts: DbStatement[] = [
      { sql: "DELETE FROM antora_pages WHERE manifest_id = ?", params: [manifestId] },
      { sql: "DELETE FROM antora_pages_fts" },
    ];
    for (const p of manifest.pages) {
      const plain = p.plainText || (p.bodyHtml || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      stmts.push({
        sql: `INSERT INTO antora_pages (manifest_id, coord, component, version, module, page_path, title, url, headings_json, body_html, sections_json, plain_text)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          manifestId,
          p.coord,
          p.component,
          p.version || "",
          p.module || "ROOT",
          p.pagePath,
          p.title,
          p.url,
          JSON.stringify(p.headings || []),
          p.bodyHtml || "",
          JSON.stringify(p.sections || {}),
          plain,
        ],
      });
      stmts.push({
        sql: "INSERT INTO antora_pages_fts (coord, title, component, url, body) VALUES (?, ?, ?, ?, ?)",
        params: [p.coord, p.title, p.component, p.url, plain],
      });
    }
    stmts.push({
      sql: "INSERT INTO audit_logs (action, target, actor, source_kind, detail) VALUES (?, ?, ?, ?, ?)",
      params: ["antora.ingest", manifest.manifestVersion, actor, "api", `${manifest.pages.length} pages from ${manifest.siteUrl}`],
    });
    await this.db.batch(stmts);

    // Re-evaluate wiki -> Antora reference drift
    const { byCoord } = await this.getActiveAntoraMap();
    const refs = await this.db.query<{ page_id: number; doc_coord: string; section: string; kind: string }>(
      "SELECT page_id, doc_coord, section, kind FROM wiki_antora_refs"
    );
    const updates: DbStatement[] = [];
    for (const ref of refs) {
      const hit = byCoord.get(ref.doc_coord);
      const status = !hit ? "missing" : ref.section && !hit.sections[ref.section] ? "drifted" : "resolved";
      updates.push({
        sql: "UPDATE wiki_antora_refs SET status = ? WHERE page_id = ? AND doc_coord = ? AND section = ? AND kind = ?",
        params: [status, ref.page_id, ref.doc_coord, ref.section, ref.kind],
      });
    }
    if (updates.length) await this.db.batch(updates);

    // Re-render wiki pages that reference Antora docs so newly ingested fragments appear immediately
    const affected = await this.db.query<{ page_id: number }>("SELECT DISTINCT page_id FROM wiki_antora_refs");
    for (const row of affected) {
      const p = await this.db.first<PageRow>("SELECT * FROM pages WHERE id = ? AND is_deleted = 0", [row.page_id]);
      if (!p || !p.latest_rev_id) continue;
      const rev = await this.db.first<RevisionRow>("SELECT * FROM revisions WHERE id = ?", [p.latest_rev_id]);
      if (!rev) continue;
      const { result: rr } = await this.renderPreview({
        title: p.full_title,
        rawContent: rev.raw_content,
        contentModel: p.content_model,
      });
      await this.db.batch([
        {
          sql: "UPDATE pages SET rendered_html = ?, rendered_toc_json = ?, plain_text = ?, updated_at = ? WHERE id = ?",
          params: [rr.html, JSON.stringify(rr.toc), rr.plainText, now, p.id],
        },
        { sql: "DELETE FROM pages_fts WHERE slug = ?", params: [p.slug] },
        {
          sql: "INSERT INTO pages_fts (slug, title, namespace, categories, body) VALUES (?, ?, ?, ?, ?)",
          params: [p.slug, p.full_title, String(p.namespace), rr.categories.join(" "), rr.plainText],
        },
      ]);
    }

    const driftedRefs = await this.getDriftedRefs();
    return { manifestId, manifestVersion: manifest.manifestVersion, pageCount: manifest.pages.length, driftedRefs };
  }

  async getDriftedRefs(): Promise<Array<{ page_slug: string; doc_coord: string; section: string; status: string }>> {
    return this.db.query(
      `SELECT p.slug AS page_slug, r.doc_coord, r.section, r.status
       FROM wiki_antora_refs r
       JOIN pages p ON p.id = r.page_id
       WHERE p.is_deleted = 0 AND r.status != 'resolved'
       ORDER BY r.status ASC, p.slug ASC`
    );
  }

  async getAntoraManifests(): Promise<
    Array<{ id: number; manifest_version: string; site_title: string; site_url: string; antora_version: string; page_count: number; is_active: number; ingested_at: string }>
  > {
    return this.db.query("SELECT * FROM antora_manifests ORDER BY id DESC LIMIT 25");
  }

  async getAntoraPages(limit = 100): Promise<
    Array<{ coord: string; component: string; version: string; title: string; url: string; headings_json: string }>
  > {
    return this.db.query(
      `SELECT coord, component, version, title, url, headings_json
       FROM antora_pages
       WHERE manifest_id = (SELECT id FROM antora_manifests WHERE is_active = 1 ORDER BY id DESC LIMIT 1)
       ORDER BY component ASC, coord ASC
       LIMIT ?`,
      [limit]
    );
  }

  async getAuditLogs(limit = 60): Promise<Array<{ id: number; action: string; target: string; actor: string; source_kind: string; detail: string; created_at: string }>> {
    return this.db.query("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", [limit]);
  }

  async recordBackupRun(run: {
    triggerKind: "scheduled" | "manual";
    target: string;
    status: "ok" | "skipped" | "error";
    commitSha?: string | null;
    pageCount?: number;
    durationMs?: number;
    message: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.db.execute(
      `INSERT INTO backup_runs (trigger_kind, target, status, commit_sha, page_count, duration_ms, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [run.triggerKind, run.target, run.status, run.commitSha ?? null, run.pageCount ?? 0, run.durationMs ?? 0, run.message, now]
    );
    if (run.status === "ok") {
      await this.db.execute(
        "INSERT INTO wiki_settings (key, value, updated_at) VALUES ('last_backup_at', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        [now, now]
      );
    }
  }

  async getBackupHistory(limit = 25): Promise<
    Array<{ id: number; trigger_kind: string; target: string; status: string; commit_sha: string | null; page_count: number; duration_ms: number; message: string; created_at: string }>
  > {
    return this.db.query("SELECT * FROM backup_runs ORDER BY id DESC LIMIT ?", [limit]);
  }

  async exportAllPagesForBackup(): Promise<
    Array<{ full_title: string; slug: string; namespace: number; content_model: string; raw_content: string; updated_at: string; rev_id: number; summary: string; author_name: string }>
  > {
    return this.db.query(
      `SELECT p.full_title, p.slug, p.namespace, p.content_model, r.raw_content, p.updated_at, r.id AS rev_id, r.summary, r.author_name
       FROM pages p
       JOIN revisions r ON r.id = p.latest_rev_id
       WHERE p.is_deleted = 0
       ORDER BY p.namespace ASC, p.slug ASC`
    );
  }

  async createPendingEdit(input: {
    title: string;
    content: string;
    contentModel?: ContentModel;
    baseRevId?: number | null;
    summary?: string;
    authorName: string;
    authorId?: number | null;
    authorProvider?: string;
    metadata?: PageContextMetadata;
    agentHarness?: string;
    agentModel?: string;
  }): Promise<PendingEditRow> {
    const parsed = parseTitle(input.title);
    const now = new Date().toISOString();
    const hasMeta = await this.hasPendingMetaColumns();
    const res = hasMeta
      ? await this.db.execute(
          `INSERT INTO pending_edits (page_slug, full_title, content_model, proposed_content, base_rev_id, summary, author_name, author_id, author_provider, status, created_at, agent_harness, agent_model, metadata_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
          [
            parsed.slug,
            parsed.fullTitle,
            input.contentModel || "wikitext",
            input.content,
            input.baseRevId ?? null,
            (input.summary || "").slice(0, 500),
            input.authorName || "Community",
            input.authorId ?? null,
            input.authorProvider || "local",
            now,
            (input.agentHarness || "").trim(),
            (input.agentModel || "").trim(),
            JSON.stringify(normalizePageMetadata(input.metadata)),
          ]
        )
      : await this.db.execute(
          `INSERT INTO pending_edits (page_slug, full_title, content_model, proposed_content, base_rev_id, summary, author_name, author_id, author_provider, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
          [
            parsed.slug,
            parsed.fullTitle,
            input.contentModel || "wikitext",
            input.content,
            input.baseRevId ?? null,
            (input.summary || "").slice(0, 500),
            input.authorName || "Community",
            input.authorId ?? null,
            input.authorProvider || "local",
            now,
          ]
        );
    const row = await this.getPendingEdit(res.lastInsertRowid);
    if (!row) throw new Error("Failed to read created pending edit");
    return row;
  }

  async getPendingEdit(id: number): Promise<PendingEditRow | null> {
    return this.db.first<PendingEditRow>("SELECT * FROM pending_edits WHERE id = ?", [id]);
  }

  async listPendingEdits(status?: string, limit = 100): Promise<PendingEditRow[]> {
    if (status) {
      return this.db.query<PendingEditRow>(
        "SELECT * FROM pending_edits WHERE status = ? ORDER BY created_at DESC LIMIT ?",
        [status, limit]
      );
    }
    return this.db.query<PendingEditRow>(
      "SELECT * FROM pending_edits ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT ?",
      [limit]
    );
  }

  async countPendingEdits(): Promise<number> {
    const row = await this.db.first<{ c: number }>("SELECT COUNT(*) AS c FROM pending_edits WHERE status = 'pending'");
    return Number(row?.c ?? 0);
  }

  async approvePendingEdit(id: number, reviewer: string, note = ""): Promise<{ pending: PendingEditRow; savedRevId: number } | null> {
    const pending = await this.getPendingEdit(id);
    if (!pending || pending.status !== "pending") return null;
    let pendingMeta: PageContextMetadata | undefined;
    if (pending.metadata_json && pending.metadata_json !== "{}") {
      try {
        const parsed = JSON.parse(pending.metadata_json) as PageContextMetadata;
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          pendingMeta = parsed;
        }
      } catch {
        pendingMeta = undefined;
      }
    }
    const saved = await this.savePage({
      title: pending.full_title,
      content: pending.proposed_content,
      contentModel: pending.content_model as ContentModel,
      summary: `${pending.summary || "Community edit"} (reviewed by ${reviewer})`,
      authorName: pending.author_name,
      authorId: pending.author_id,
      sourceKind: "human",
      metadata: pendingMeta,
      agentHarness: pending.agent_harness || undefined,
      agentModel: pending.agent_model || undefined,
    });
    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE pending_edits SET status = 'approved', reviewed_by = ?, review_note = ?, reviewed_at = ? WHERE id = ?`,
      [reviewer, note.slice(0, 500), now, id]
    );
    const updated = await this.getPendingEdit(id);
    return { pending: updated!, savedRevId: saved.revision.id };
  }

  async rejectPendingEdit(id: number, reviewer: string, note = ""): Promise<PendingEditRow | null> {
    const pending = await this.getPendingEdit(id);
    if (!pending || pending.status !== "pending") return null;
    const now = new Date().toISOString();
    await this.db.execute(
      `UPDATE pending_edits SET status = 'rejected', reviewed_by = ?, review_note = ?, reviewed_at = ? WHERE id = ?`,
      [reviewer, note.slice(0, 500), now, id]
    );
    return this.getPendingEdit(id);
  }
}

export interface PendingEditRow {
  id: number;
  page_slug: string;
  full_title: string;
  content_model: string;
  proposed_content: string;
  base_rev_id: number | null;
  summary: string;
  author_name: string;
  author_id: number | null;
  author_provider: string;
  status: string;
  reviewed_by: string | null;
  review_note: string;
  reviewed_at: string | null;
  created_at: string;
  agent_harness?: string;
  agent_model?: string;
  metadata_json?: string;
}
