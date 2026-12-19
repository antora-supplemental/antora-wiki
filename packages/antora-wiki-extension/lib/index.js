"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { setSharedBridgeState, normalizeSlug } = require("./asciidoc-wiki-macros.js");

function extractArticleParts(fullHtml) {
  const articleMatch = fullHtml.match(/<article[^>]*class="[^"]*doc[^"]*"[^>]*>([\s\S]*?)<\/article>/i);
  const body = articleMatch ? articleMatch[1] : fullHtml;
  const headings = [];
  const sections = {};

  const sectionRe = /<h([2-4])[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[2-4][^>]*id="|$)/gi;
  let m;
  while ((m = sectionRe.exec(body)) !== null) {
    const level = Number(m[1]);
    const id = m[2];
    const headingText = m[3].replace(/<[^>]+>/g, "").trim();
    const sectionBody = m[4].replace(/<\/div>\s*$/i, "").trim();
    headings.push({ id, text: headingText, level });
    sections[id] = `<h${level} id="${id}">${m[3]}</h${level}>\n${sectionBody}`;
    // Also expose normalized slug alias (strips leading Asciidoctor `_` and converts `_` -> `-`)
    const norm = id.replace(/^_+/, "").replace(/_/g, "-");
    if (norm && !sections[norm]) sections[norm] = sections[id];
  }

  // Also grab Antora sect1 containers for richer section transclusion
  const sect1Re = /<div class="sect1">[\s\S]*?<h2 id="([^"]+)">([\s\S]*?)<\/h2>\s*<div class="sectionbody">([\s\S]*?)<\/div>\s*<\/div>/gi;
  while ((m = sect1Re.exec(body)) !== null) {
    const id = m[1];
    sections[id] = m[3].trim();
    const norm = id.replace(/^_+/, "").replace(/_/g, "-");
    if (norm) sections[norm] = m[3].trim();
  }

  const plainText = body.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return { bodyHtml: body, headings, sections, plainText };
}

function readSharedShellAsset(relPath) {
  const candidate = path.resolve(__dirname, "../../shared-shell", relPath);
  if (fs.existsSync(candidate)) return fs.readFileSync(candidate);
  return null;
}

function register(context, { config = {} } = {}) {
  const logger = context.getLogger ? context.getLogger("@antora-supplemental/wiki-bridge") : console;
  const wikiUrl = String(config.wikiUrl || process.env.ANTORA_WIKI_URL || "https://wiki.antora-supplemental.org").replace(/\/$/, "");
  const missingTargetPolicy = config.missingTargetPolicy === "strict" ? "strict" : "loose";
  const injectShell = config.injectHybridShell !== false;
  const syncOnPublish = Boolean(config.syncOnPublish);
  const slugMap = new Map();
  let latestManifest = null;

  context.on("playbookBuilt", async ({ playbook }) => {
    // 1. Load live wiki slug registry (graceful offline fallback)
    try {
      const slugUrl = `${wikiUrl}/api/v1/slugs`;
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(slugUrl, { signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        for (const p of data.pages || []) {
          slugMap.set(normalizeSlug(p.slug).toLowerCase(), p);
        }
        logger.info(`Loaded ${slugMap.size} wiki slugs from ${slugUrl}`);
      }
    } catch {
      if (config.slugSnapshotFile && fs.existsSync(config.slugSnapshotFile)) {
        const snap = JSON.parse(fs.readFileSync(config.slugSnapshotFile, "utf8"));
        for (const p of snap.pages || []) {
          slugMap.set(normalizeSlug(p.slug).toLowerCase(), p);
        }
        logger.info(`Loaded ${slugMap.size} wiki slugs from snapshot ${config.slugSnapshotFile}`);
      } else {
        logger.info(`Wiki slug registry unreachable; wiki: macros will emit stable /w/redirect links.`);
      }
    }

    // Register Asciidoctor macros via string module path (Antora 3 canonical API)
    setSharedBridgeState({ wikiUrl, slugMap, missingTargetPolicy, logger });
    const macroModulePath = require.resolve("./asciidoc-wiki-macros.js");
    playbook.asciidoc = playbook.asciidoc || {};
    const existing = playbook.asciidoc.extensions || [];
    if (!existing.includes(macroModulePath)) {
      playbook.asciidoc.extensions = [...existing, macroModulePath];
    }
    logger.info(`[wiki-bridge] Ready (${slugMap.size} wiki slugs indexed for ${wikiUrl}).`);
  });

  context.on("uiLoaded", ({ uiCatalog }) => {
    if (!injectShell || !uiCatalog) return;
    const assets = [
      { rel: "css/hybrid-shell.css", out: "css/hybrid-shell.css" },
      { rel: "css/sticky-tables.css", out: "css/sticky-tables.css" },
      { rel: "js/sticky-tables.js", out: "js/sticky-tables.js" },
    ];
    for (const a of assets) {
      const buf = readSharedShellAsset(a.rel);
      if (!buf) continue;
      if (!uiCatalog.findByType("asset").some((f) => f.path === a.out)) {
        uiCatalog.addFile({
          type: "asset",
          path: a.out,
          contents: buf,
          out: { path: path.posix.join("_", a.out) },
        });
      }
    }
  });

  context.on("pagesComposed", ({ contentCatalog, playbook }) => {
    if (!injectShell) return;
    const pages = contentCatalog.getPages((p) => Boolean(p.out && p.contents));
    const docsTitle = playbook.site?.title || "Antora Docs";
    const stripHtml = `<div class="hybrid-docs-strip" role="region" aria-label="Companion Wiki bridge"><span><span class="hybrid-badge hybrid-badge-docs">Antora 3 Docs</span> ${docsTitle} &middot; Normative Git-backed specs</span><a href="${wikiUrl}/wiki/Main_Page" target="_blank" rel="noopener">Open Live Companion Wiki &rarr;</a></div>`;

    for (const page of pages) {
      let html = page.contents.toString("utf8");
      if (!html.includes("hybrid-shell.css")) {
        const uiRel = page.pub?.url ? path.posix.relative(path.posix.dirname(page.pub.url), "/_").replace(/\\/g, "/") : "_";
        const basePrefix = uiRel.startsWith(".") ? uiRel : uiRel || "_";
        const headInject = `<link rel="stylesheet" href="${basePrefix}/css/hybrid-shell.css" />\n<link rel="stylesheet" href="${basePrefix}/css/sticky-tables.css" />\n`;
        const jsInject = `<script src="${basePrefix}/js/sticky-tables.js"></script>\n`;
        html = html.replace("</head>", `${headInject}</head>`);
        html = html.replace("</body>", `${jsInject}</body>`);
      }
      if (!html.includes("hybrid-docs-strip") && /<body[^>]*>/i.test(html)) {
        html = html.replace(/(<body[^>]*>)/i, `$1\n${stripHtml}`);
      }
      page.contents = Buffer.from(html, "utf8");
    }
  });

  context.on("beforePublish", ({ contentCatalog, siteCatalog, playbook }) => {
    const siteUrl = String(playbook.site?.url || "https://docs.antora-supplemental.org").replace(/\/$/, "");
    const pages = contentCatalog.getPages((p) => Boolean(p.out && p.contents));
    const manifestPages = [];
    const searchChunks = [];

    for (const page of pages) {
      const src = page.src || {};
      const ver = src.version || "latest";
      const comp = src.component || "ROOT";
      const mod = src.module || "ROOT";
      const relPath = src.relative || src.basename || "index.adoc";
      const coord = `${ver}@${comp}:${mod}:${relPath}`;
      const urlPath = page.pub?.url || "/";
      const fullUrl = `${siteUrl}${urlPath}`;
      const html = page.contents.toString("utf8");
      const title = (page.asciidoc?.doctitle || src.stem || relPath).replace(/<[^>]+>/g, "").trim();
      const extracted = extractArticleParts(html);

      const pageEntry = {
        coord,
        component: comp,
        version: ver,
        module: mod,
        pagePath: relPath,
        title,
        url: fullUrl,
        headings: extracted.headings,
        bodyHtml: extracted.bodyHtml,
        sections: extracted.sections,
        plainText: extracted.plainText,
      };
      manifestPages.push(pageEntry);
      searchChunks.push({ coord, title, component: comp, version: ver, url: fullUrl, text: extracted.plainText.slice(0, 4000) });

      const fragHash = crypto.createHash("sha256").update(coord).digest("hex").slice(0, 16);
      siteCatalog.addFile({
        contents: Buffer.from(JSON.stringify(pageEntry, null, 2), "utf8"),
        out: { path: `_/wiki-bridge/fragments/${fragHash}.json` },
      });
    }

    const digest = crypto.createHash("sha256").update(JSON.stringify(manifestPages.map((p) => [p.coord, p.plainText]))).digest("hex").slice(0, 16);
    latestManifest = {
      manifestVersion: `sha256:${digest}`,
      siteTitle: playbook.site?.title || "Antora Docs",
      siteUrl,
      antoraVersion: "3.1.x",
      generatedAt: new Date().toISOString(),
      pages: manifestPages,
    };

    siteCatalog.addFile({
      contents: Buffer.from(JSON.stringify(latestManifest, null, 2), "utf8"),
      out: { path: "_/wiki-bridge/manifest.json" },
    });
    siteCatalog.addFile({
      contents: Buffer.from(JSON.stringify(searchChunks, null, 2), "utf8"),
      out: { path: "_/wiki-bridge/search-chunks.json" },
    });

    logger.info(`Emitted _/wiki-bridge/manifest.json (${manifestPages.length} pages, ${latestManifest.manifestVersion})`);
  });

  context.on("sitePublished", async () => {
    if (!syncOnPublish || !latestManifest) return;
    const token = config.apiToken || process.env.ANTORA_WIKI_TOKEN;
    if (!token) {
      logger.warn("syncOnPublish enabled but ANTORA_WIKI_TOKEN is not set — skipping live ingest.");
      return;
    }
    try {
      const res = await fetch(`${wikiUrl}/api/v1/antora/ingest`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(latestManifest),
      });
      if (!res.ok) {
        logger.warn(`Wiki ingest returned HTTP ${res.status}: ${await res.text()}`);
        return;
      }
      const data = await res.json();
      logger.info(`Synced manifest ${data.manifestVersion} (${data.pageCount} pages; ${data.driftedRefs?.length || 0} drifted refs).`);
    } catch (err) {
      logger.warn(`Wiki ingest failed: ${err.message}`);
    }
  });
}

module.exports = { register, extractArticleParts };
