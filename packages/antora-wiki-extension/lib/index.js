"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { setSharedBridgeState, normalizeSlug } = require("./asciidoc-wiki-macros.js");

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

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
    const norm = id.replace(/^_+/, "").replace(/_/g, "-");
    if (norm && !sections[norm]) sections[norm] = sections[id];
  }

  const sect1Re = /<div class="sect1">[\s\S]*?<h2 id="([^"]+)">([\s\S]*?)<\/h2>\s*<div class="sectionbody">([\s\S]*?)<\/div>\s*<\/div>/gi;
  while ((m = sect1Re.exec(body)) !== null) {
    const id = m[1];
    sections[id] = m[3].trim();
    const norm = id.replace(/^_+/, "").replace(/_/g, "-");
    if (norm) sections[norm] = m[3].trim();
  }

  const plainText = body
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { bodyHtml: body, headings, sections, plainText };
}

function readAsset(relPath) {
  // Check standalone bundled assets first (for external GitHub installs), then workspace shared-shell
  const localCandidate = path.resolve(__dirname, "../assets", relPath);
  if (fs.existsSync(localCandidate)) return fs.readFileSync(localCandidate);
  const sharedCandidate = path.resolve(__dirname, "../../shared-shell", relPath);
  if (fs.existsSync(sharedCandidate)) return fs.readFileSync(sharedCandidate);
  return null;
}

function pickConfig(config, ...names) {
  for (const name of names) {
    if (config[name] !== undefined) return config[name];
    const lower = name.toLowerCase();
    if (config[lower] !== undefined) return config[lower];
  }
  return undefined;
}

function register(context, payload) {
  const { config = {} } = payload && typeof payload === "object" ? payload : {};
  const logger = context.getLogger ? context.getLogger("@antora-supplemental/wiki-bridge") : console;
  const wikiUrl = String(pickConfig(config, "wikiUrl", "wiki_url") || process.env.ANTORA_WIKI_URL || "https://wiki.antora-supplemental.org").replace(/\/$/, "");
  const wikiTitle = String(pickConfig(config, "wikiTitle", "wiki_title") || "Companion Wiki");
  const docsLabel = String(pickConfig(config, "docsLabel", "docs_label") || "Docs");
  const wikiLabel = String(pickConfig(config, "wikiLabel", "wiki_label") || "Wiki");
  const rawWikiSkin = String(pickConfig(config, "wikiSkin", "wiki_skin") || "").trim().toLowerCase();
  const wikiSkin = rawWikiSkin === "modern" || rawWikiSkin === "classic" ? rawWikiSkin : "";
  const missingTargetPolicy = pickConfig(config, "missingTargetPolicy", "missing_target_policy") === "strict" ? "strict" : "loose";
  const privateDocs = Boolean(pickConfig(config, "privateDocs", "private_docs"));
  const rawExportManifest = pickConfig(config, "exportManifest", "export_manifest");
  const exportManifest = rawExportManifest !== undefined ? Boolean(rawExportManifest) : !privateDocs;
  const injectNavbarButton = pickConfig(config, "injectNavbarButton", "inject_navbar_button") !== false;
  const injectFooterEntry = pickConfig(config, "injectFooterEntry", "inject_footer_entry") !== false;
  const injectBanner = Boolean(pickConfig(config, "injectBanner", "inject_banner"));
  const injectStickyTables = pickConfig(config, "injectStickyTables", "inject_sticky_tables") !== false;
  const injectShell = pickConfig(config, "injectHybridShell", "inject_hybrid_shell") !== false;
  const syncOnPublish = privateDocs ? false : Boolean(pickConfig(config, "syncOnPublish", "sync_on_publish"));
  const slugSnapshotFile = pickConfig(config, "slugSnapshotFile", "slug_snapshot_file");
  const apiTokenCfg = pickConfig(config, "apiToken", "api_token");
  const slugMap = new Map();
  let latestManifest = null;

  if (privateDocs && Boolean(pickConfig(config, "syncOnPublish", "sync_on_publish"))) {
    logger.info("[wiki-bridge] privateDocs: true — ignoring syncOnPublish so private pages never leak to the public wiki.");
  }

  context.on("playbookBuilt", async ({ playbook }) => {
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
      if (slugSnapshotFile && fs.existsSync(slugSnapshotFile)) {
        const snap = JSON.parse(fs.readFileSync(slugSnapshotFile, "utf8"));
        for (const p of snap.pages || []) {
          slugMap.set(normalizeSlug(p.slug).toLowerCase(), p);
        }
        logger.info(`Loaded ${slugMap.size} wiki slugs from snapshot ${slugSnapshotFile}`);
      } else {
        logger.info("Wiki slug registry unreachable; wiki: macros will emit stable /w/redirect links.");
      }
    }

    setSharedBridgeState({ wikiUrl, slugMap, missingTargetPolicy, logger });
    const macroModulePath = require.resolve("./asciidoc-wiki-macros.js");
    playbook.asciidoc = playbook.asciidoc || {};
    const existing = playbook.asciidoc.extensions || [];
    if (!existing.includes(macroModulePath)) {
      playbook.asciidoc.extensions = [...existing, macroModulePath];
    }
    logger.info(
      `[wiki-bridge] Ready (${slugMap.size} wiki slugs for ${wikiUrl}; mode=${privateDocs ? "private-docs-consumer" : "public-bridge"}).`
    );
  });

  context.on("uiLoaded", ({ uiCatalog }) => {
    if (!injectShell || !uiCatalog) return;
    const assets = [{ rel: "css/wiki-bridge-chrome.css", out: "css/wiki-bridge-chrome.css" }];
    if (injectBanner) {
      assets.push({ rel: "css/hybrid-shell.css", out: "css/hybrid-shell.css" });
    }
    if (injectStickyTables) {
      assets.push(
        { rel: "css/sticky-tables.css", out: "css/sticky-tables.css" },
        { rel: "js/sticky-tables.js", out: "js/sticky-tables.js" }
      );
    }
    for (const a of assets) {
      const buf = readAsset(a.rel);
      if (!buf) continue;
      const outPath = path.posix.join("_", a.out);
      if (!uiCatalog.findByType("asset").some((f) => f.path === a.out || (f.out && f.out.path === outPath))) {
        uiCatalog.addFile({
          type: "asset",
          path: a.out,
          contents: buf,
          out: { path: outPath },
        });
      }
    }
  });

  context.on("pagesComposed", ({ contentCatalog, playbook }) => {
    if (!injectShell) return;
    const pages = contentCatalog.getPages((p) => Boolean(p.out && p.contents));
    const docsTitle = (playbook.site && playbook.site.title) || "Antora Docs";
    const safeWikiUrl = escapeHtml(wikiUrl);
    const safeWikiTitle = escapeHtml(wikiTitle);
    const safeDocsLabel = escapeHtml(docsLabel);
    const safeWikiLabel = escapeHtml(wikiLabel);
    const wikiMainHref = `${safeWikiUrl}/wiki/Main_Page${wikiSkin ? `?ui=${wikiSkin}` : ""}`;

    const navbarBtnHtml =
      `\n      <nav class="hybrid-switcher hybrid-nav-switcher" data-wiki-bridge="navbar" aria-label="Surface switcher">` +
      `<span class="hybrid-switcher-link is-active" aria-current="page">${safeDocsLabel}</span>` +
      `<a class="hybrid-switcher-link" href="${wikiMainHref}" rel="noopener" title="Open ${safeWikiTitle} (companion live wiki)" aria-label="Switch to ${safeWikiTitle}">${safeWikiLabel}</a>` +
      `</nav>`;

    const footerNote = privateDocs
      ? "(private docs &rarr; public wiki bridge)"
      : "(cooperative docs &harr; wiki bridge)";
    const footerBlockHtml =
      `\n  <div class="footer-related hybrid-footer-wiki" data-wiki-bridge="footer" aria-label="Companion Wiki">` +
      `\n    <p class="footer-related-label">Companion Wiki</p>` +
      `\n    <p class="footer-related-links">` +
      `\n      <a href="${wikiMainHref}" rel="noopener">${safeWikiTitle}</a>` +
      `\n      &middot; <a href="${safeWikiUrl}/wiki/Main_Page?ui=modern" rel="noopener">Modern</a>` +
      `\n      &middot; <a href="${safeWikiUrl}/wiki/Main_Page?ui=classic" rel="noopener">Classic</a>` +
      `\n      &middot; <a href="${safeWikiUrl}/wiki/Special:RecentChanges" rel="noopener">Recent changes</a>` +
      `\n      &middot; <a href="${safeWikiUrl}/wiki/Special:Search" rel="noopener">Unified search</a>` +
      `\n      <span class="hybrid-footer-wiki-note">${footerNote}</span>` +
      `\n    </p>` +
      `\n  </div>`;

    const stripHtml = `<div class="hybrid-docs-strip" role="region" aria-label="Companion Wiki bridge"><span><span class="hybrid-badge hybrid-badge-docs">Antora 3 Docs</span> ${escapeHtml(docsTitle)} &middot; Normative Git-backed specs</span><a href="${wikiMainHref}" rel="noopener">Open ${safeWikiTitle} &rarr;</a></div>`;

    for (const page of pages) {
      let html = page.contents.toString("utf8");
      const outNorm = page.out && page.out.path
        ? "/" + String(page.out.path).replace(/\\/g, "/").replace(/^\/+/, "")
        : null;
      const pageDir = outNorm
        ? path.posix.dirname(outNorm)
        : (page.pub && page.pub.url
            ? (page.pub.url.endsWith("/") ? page.pub.url : path.posix.dirname(page.pub.url))
            : "/");
      const basePrefix = path.posix.relative(pageDir, "/_") || "_";

      if (!html.includes("wiki-bridge-chrome.css") && html.includes("</head>")) {
        let headInject = `<link rel="stylesheet" href="${basePrefix}/css/wiki-bridge-chrome.css" />\n`;
        if (injectBanner) headInject += `<link rel="stylesheet" href="${basePrefix}/css/hybrid-shell.css" />\n`;
        if (injectStickyTables && !html.includes("sticky-tables.css")) {
          headInject += `<link rel="stylesheet" href="${basePrefix}/css/sticky-tables.css" />\n`;
        }
        html = html.replace("</head>", `${headInject}</head>`);
      }

      if (injectStickyTables && !html.includes("sticky-tables.js") && html.includes("</body>")) {
        html = html.replace("</body>", `<script src="${basePrefix}/js/sticky-tables.js" defer></script>\n</body>`);
      }

      // Force-inject segmented [Docs | Wiki] surface switcher right after .navbar-brand (matching wiki.devcentr.org),
      // falling back to .navbar-end or before </nav> for minimal custom headers.
      if (injectNavbarButton && !html.includes('data-wiki-bridge="navbar"')) {
        const brandOpenRe = /<div\b[^>]*class="[^"]*\bnavbar-brand\b[^"]*"[^>]*>/i;
        const brandOpen = brandOpenRe.exec(html);
        if (brandOpen) {
          const divTokenRe = /<div\b[^>]*>|<\/div\s*>/gi;
          divTokenRe.lastIndex = brandOpen.index + brandOpen[0].length;
          let depth = 1;
          let closeEnd = -1;
          let tok;
          while ((tok = divTokenRe.exec(html)) !== null) {
            if (tok[0].startsWith("</")) depth--;
            else depth++;
            if (depth === 0) {
              closeEnd = tok.index + tok[0].length;
              break;
            }
          }
          if (closeEnd >= 0) {
            html = html.slice(0, closeEnd) + navbarBtnHtml + html.slice(closeEnd);
          }
        }
        if (!html.includes('data-wiki-bridge="navbar"')) {
          if (/<div\b[^>]*class="[^"]*\bnavbar-end\b[^"]*"[^>]*>/i.test(html)) {
            html = html.replace(/(<div\b[^>]*class="[^"]*\bnavbar-end\b[^"]*"[^>]*>)/i, `$1${navbarBtnHtml}`);
          } else if (/<nav\b[^>]*class="[^"]*\bnavbar\b[^"]*"[^>]*>[\s\S]*?<\/nav>/i.test(html)) {
            html = html.replace(/(<nav\b[^>]*class="[^"]*\bnavbar\b[^"]*"[^>]*>[\s\S]*?)(<\/nav>)/i, `$1${navbarBtnHtml}$2`);
          }
        }
      }

      // Force-inject cooperative Wiki entry strictly inside site <footer class="footer"> (never doc-zone)
      if (injectFooterEntry && !html.includes('data-wiki-bridge="footer"')) {
        const footerRe = /(<footer\b[^>]*\bclass="(?:[^"]*\s)?footer(?:\s[^"]*)?"[^>]*>)/i;
        if (footerRe.test(html)) {
          html = html.replace(footerRe, `$1${footerBlockHtml}`);
        }
      }

      if (injectBanner && !html.includes("hybrid-docs-strip") && /<body[^>]*>/i.test(html)) {
        html = html.replace(/(<body[^>]*>)/i, `$1\n${stripHtml}`);
      }

      page.contents = Buffer.from(html, "utf8");
    }
  });

  context.on("beforePublish", ({ contentCatalog, siteCatalog, playbook }) => {
    if (!exportManifest) {
      logger.info("[wiki-bridge] exportManifest disabled (privateDocs mode) — skipping manifest/fragment emission.");
      return;
    }

    const siteUrl = String((playbook.site && playbook.site.url) || "https://docs.antora-supplemental.org").replace(/\/$/, "");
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
      const urlPath = (page.pub && page.pub.url) || "/";
      const fullUrl = `${siteUrl}${urlPath}`;
      const html = page.contents.toString("utf8");
      const title = ((page.asciidoc && page.asciidoc.doctitle) || src.stem || relPath).replace(/<[^>]+>/g, "").trim();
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

    const digest = crypto
      .createHash("sha256")
      .update(JSON.stringify(manifestPages.map((p) => [p.coord, p.plainText])))
      .digest("hex")
      .slice(0, 16);
    latestManifest = {
      manifestVersion: `sha256:${digest}`,
      siteTitle: (playbook.site && playbook.site.title) || "Antora Docs",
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
    if (privateDocs || !syncOnPublish || !latestManifest) return;
    const token = apiTokenCfg || process.env.ANTORA_WIKI_TOKEN;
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
      logger.info(`Synced manifest ${data.manifestVersion} (${data.pageCount} pages; ${data.driftedRefs ? data.driftedRefs.length : 0} drifted refs).`);
    } catch (err) {
      logger.warn(`Wiki ingest failed: ${err.message}`);
    }
  });
}

module.exports = { register, extractArticleParts };
