import { escapeHtml, slugToHref, type TocEntry } from "@antora-supplemental/wikitext-engine";
import type { AuthUser } from "../auth/auth.js";
import { getModernPresetMeta } from "../services/theme-presets.js";

export interface TreeItem {
  full_title: string;
  slug: string;
  namespace: number;
}

export interface PageMetaHead {
  audience?: string;
  usageContext?: string;
  status?: string;
  diataxis?: string;
  docType?: string;
  keywords?: string[];
  origAuthor?: string;
  origAuthorName?: string;
  lastAuthor?: string;
  lastAuthorName?: string;
  createdAt?: string;
  modifiedAt?: string;
  canonicalDocsUrl?: string;
}

export interface LayoutOptions {
  title: string;
  siteName: string;
  docsBaseUrl: string;
  publicUrl: string;
  canonicalPath: string;
  stickyTablesDefault: boolean;
  auth: AuthUser;
  toc?: TocEntry[];
  treePages?: TreeItem[];
  currentSlug?: string;
  pageStyles?: string[];
  themePresetCss?: string;
  themePresetKey?: string;
  defaultUiSkin?: "modern" | "classic";
  initialUiSkin?: "modern" | "classic";
  isMainPage?: boolean;
  siteStats?: {
    totalPages: number;
    articles: number;
    templates: number;
    categories: number;
    antoraPages: number;
  };
  tenantDesignSystemCss?: string;
  orgName?: string;
  orgUrl?: string;
  partnerLinks?: Array<{ name: string; url: string }>;
  pendingCount?: number;
  description?: string;
  schemaType?: "WebSite" | "TechArticle" | "Article";
  breadcrumbs?: Array<{ name: string; url: string }>;
  bodyHtml: string;
  extraHead?: string;
  extraScripts?: string;
  isContentPage?: boolean;
  pageMeta?: PageMetaHead;
}

const NS_LABELS: Record<number, string> = {
  0: "Main",
  102: "Reference",
  104: "Guide",
  100: "Docs",
  4: "Project",
  12: "Help",
  10: "Templates",
  1: "Talk",
};

function renderPageTree(pages: TreeItem[], currentSlug?: string): string {
  const grouped = new Map<number, TreeItem[]>();
  for (const p of pages) {
    if (p.namespace === 10 && p.slug !== "Template:Infobox" && p.slug !== "Template:Ambox" && p.slug !== "Template:Docs_moved" && p.slug !== "Template:Sticky_header") {
      continue;
    }
    const list = grouped.get(p.namespace) || [];
    list.push(p);
    grouped.set(p.namespace, list);
  }
  const order = [0, 102, 104, 4, 100, 12, 1, 10];
  let html = "";
  for (const ns of order) {
    const list = grouped.get(ns);
    if (!list || !list.length) continue;
    html += `<div class="mw-tree-ns"><div class="mw-tree-ns-title">${escapeHtml(NS_LABELS[ns] || `NS ${ns}`)}</div><ul class="mw-tree-list">`;
    for (const item of list.slice(0, 30)) {
      const cls = item.slug === currentSlug ? ' class="is-current"' : "";
      const label = item.full_title.includes(":") ? item.full_title.split(":").slice(1).join(":") : item.full_title;
      html += `<li><a href="${slugToHref(item.slug)}"${cls} title="${escapeHtml(item.full_title)}">${escapeHtml(label)}</a></li>`;
    }
    html += `</ul></div>`;
  }
  return html;
}

export function renderLayout(opts: LayoutOptions): string {
  const canonicalUrl = `${opts.publicUrl.replace(/\/$/, "")}${opts.canonicalPath}`;
  const fullTitle = opts.title === opts.siteName ? opts.siteName : `${opts.title} — ${opts.siteName}`;
  const toc = opts.toc || [];
  const stickyDefault = opts.stickyTablesDefault ? "on" : "off";
  const defaultSkin: "modern" | "classic" = opts.defaultUiSkin === "classic" ? "classic" : "modern";
  const initialSkin: "modern" | "classic" = opts.initialUiSkin === "classic" ? "classic" : opts.initialUiSkin === "modern" ? "modern" : defaultSkin;
  const modernMeta = getModernPresetMeta(opts.themePresetKey);
  const presetKey = modernMeta.presetKey;
  const stats = opts.siteStats;
  const mainPageHeroHtml = opts.isMainPage
    ? `<section class="wiki-modern-hero" aria-label="Wiki overview">
    <div class="wiki-modern-hero-bg">${modernMeta.heroBackdropSvg}</div>
    <div class="wiki-modern-hero-inner">
      <div>
        <p class="wiki-modern-eyebrow">${escapeHtml(modernMeta.eyebrow)}</p>
        <h1 class="wiki-modern-hero-title">${escapeHtml(modernMeta.heroTitle)}</h1>
        <p class="wiki-modern-hero-subtitle">${escapeHtml(modernMeta.heroSubtitle)}</p>
        <form class="wiki-modern-hero-search" action="/wiki/Special:Search" method="get" role="search">
          <div class="wiki-modern-hero-search-field">
            <svg class="wiki-modern-hero-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input class="wiki-modern-hero-search-input" type="search" name="q" placeholder="${escapeHtml(modernMeta.searchPlaceholder)}" autocomplete="off" aria-label="Search ${escapeHtml(opts.siteName)}" />
          </div>
          <button class="wiki-modern-hero-search-btn" type="submit"><span>Search &rarr;</span></button>
        </form>
        <div class="wiki-modern-hero-links">
          <a href="/wiki/Special:AllPages">Browse all pages</a>
          <a href="/wiki/Special:Categories">Categories</a>
          <a href="/wiki/Special:RecentChanges">Recent changes</a>
          <a href="/wiki/Special:AntoraBridge">Antora bridge</a>
        </div>
      </div>
      ${
        stats
          ? `<div class="wiki-modern-stats" aria-label="Wiki statistics">
        <a class="wiki-modern-stat-card" href="/wiki/Special:AllPages">
          <span class="wiki-modern-stat-label">Articles</span>
          <span class="wiki-modern-stat-value">${stats.articles}</span>
        </a>
        <a class="wiki-modern-stat-card" href="/wiki/Special:AllPages?ns=10">
          <span class="wiki-modern-stat-label">Templates</span>
          <span class="wiki-modern-stat-value">${stats.templates}</span>
        </a>
        <a class="wiki-modern-stat-card" href="/wiki/Special:AntoraBridge">
          <span class="wiki-modern-stat-label">Antora Docs</span>
          <span class="wiki-modern-stat-value">${stats.antoraPages}</span>
        </a>
        <a class="wiki-modern-stat-card" href="/wiki/Special:Categories">
          <span class="wiki-modern-stat-label">Categories</span>
          <span class="wiki-modern-stat-value">${stats.categories}</span>
        </a>
      </div>`
          : ""
      }
    </div>
  </section>`
    : "";
  const schemaGraph: Record<string, unknown>[] = [
    {
      "@type": "Organization",
      name: opts.orgName || "antora-supplemental",
      url: opts.orgUrl || "https://antora-supplemental.org/",
    },
    {
      "@type": "WebSite",
      name: opts.siteName,
      url: opts.publicUrl,
      potentialAction: {
        "@type": "SearchAction",
        target: `${opts.publicUrl.replace(/\/$/, "")}/wiki/Special:Search?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ];
  if (opts.isContentPage) {
    const pm = opts.pageMeta || {};
    const articleNode: Record<string, unknown> = {
      "@type": opts.schemaType || "TechArticle",
      headline: opts.title,
      url: canonicalUrl,
      description: opts.description || `${opts.title} on ${opts.siteName}`,
      isPartOf: { "@type": "WebSite", name: opts.siteName, url: opts.publicUrl },
    };
    if (pm.origAuthorName || pm.origAuthor) {
      articleNode.author = { "@type": "Person", name: pm.origAuthorName || pm.origAuthor };
    }
    if (pm.lastAuthorName || pm.lastAuthor) {
      articleNode.contributor = { "@type": "Person", name: pm.lastAuthorName || pm.lastAuthor };
    }
    if (pm.createdAt) articleNode.dateCreated = pm.createdAt;
    if (pm.modifiedAt) articleNode.dateModified = pm.modifiedAt;
    if (pm.keywords && pm.keywords.length) articleNode.keywords = pm.keywords.join(", ");
    if (pm.audience) articleNode.audience = { "@type": "Audience", audienceType: pm.audience };
    schemaGraph.push(articleNode);
  }
  if (opts.breadcrumbs && opts.breadcrumbs.length) {
    schemaGraph.push({
      "@type": "BreadcrumbList",
      itemListElement: opts.breadcrumbs.map((b, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: b.name,
        item: `${opts.publicUrl.replace(/\/$/, "")}${b.url}`,
      })),
    });
  }
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@graph": schemaGraph });

  const tocHtml = toc.length
    ? `<ul class="vector-toc-list"><li><a href="#top"><strong>(Top)</strong></a></li>${toc
        .map(
          (t) =>
            `<li class="vector-toc-level-${t.level}"><a href="#${escapeHtml(t.id)}">${escapeHtml(t.text)}</a></li>`
        )
        .join("")}</ul>`
    : `<p style="color:var(--color-subtle);font-size:0.8rem;margin:0.4rem 0.25rem;">No headings on this page.</p>`;

  const customStyles = (opts.pageStyles || []).length
    ? `<style>${(opts.pageStyles || []).join("\n")}</style>`
    : "";
  const presetStyle = opts.themePresetCss
    ? `<style data-wiki-theme-preset>${opts.themePresetCss}</style>`
    : "";
  const tenantStyle = opts.tenantDesignSystemCss
    ? `<style data-tenant-design-system>${opts.tenantDesignSystemCss}</style>`
    : "";
  const partnerHtml = (opts.partnerLinks && opts.partnerLinks.length
    ? opts.partnerLinks
    : [
        { name: "DevCentr", url: "https://devcentr.org" },
        { name: "FreeCLI", url: "https://freecli.github.io/" },
        { name: "dlang-supplemental", url: "https://github.com/dlang-supplemental" },
      ]
  )
    .map((p) => `<a href="${escapeHtml(p.url)}" rel="noopener">${escapeHtml(p.name)}</a>`)
    .join("\n        ");
  const pendingBadge = opts.pendingCount && opts.pendingCount > 0 ? ` (${opts.pendingCount})` : "";

  const authControl =
    opts.auth.via !== "none"
      ? `<a class="hybrid-btn" href="/wiki/Special:Settings" title="Signed in as ${escapeHtml(opts.auth.username)}">${escapeHtml(opts.auth.username)}</a><form method="post" action="/special/logout" style="display:inline;margin:0"><button class="hybrid-icon-btn" type="submit" title="Log out" aria-label="Log out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></button></form>`
      : `<a class="hybrid-btn" href="/wiki/Special:Login">Log in</a>`;

  return `<!DOCTYPE html>
<html lang="en" class="vector-feature-custom-font-size-clientpref-1" data-sticky-tables="${stickyDefault}" data-ui-skin="${initialSkin}" data-default-ui-skin="${defaultSkin}" data-theme-preset="${escapeHtml(presetKey)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(opts.description || `${opts.title} — Hybrid Antora 3 + MediaWiki living reference wiki.`)}" />
  ${opts.pageMeta?.origAuthor || opts.pageMeta?.lastAuthor ? `<meta name="author" content="${escapeHtml(opts.pageMeta.origAuthor || opts.pageMeta.lastAuthor || "")}" />` : ""}
  ${opts.pageMeta?.keywords?.length ? `<meta name="keywords" content="${escapeHtml(opts.pageMeta.keywords.join(", "))}" />` : ""}
  ${opts.pageMeta?.audience ? `<meta name="dcterms.audience" content="${escapeHtml(opts.pageMeta.audience)}" />` : ""}
  ${opts.pageMeta?.origAuthor ? `<meta name="dcterms.creator" content="${escapeHtml(opts.pageMeta.origAuthor)}" />` : ""}
  ${opts.pageMeta?.lastAuthor ? `<meta name="dcterms.contributor" content="${escapeHtml(opts.pageMeta.lastAuthor)}" />` : ""}
  ${opts.pageMeta?.createdAt ? `<meta name="dcterms.created" content="${escapeHtml(opts.pageMeta.createdAt)}" />` : ""}
  ${opts.pageMeta?.modifiedAt ? `<meta name="dcterms.modified" content="${escapeHtml(opts.pageMeta.modifiedAt)}" />` : ""}
  ${opts.pageMeta?.diataxis || opts.pageMeta?.docType ? `<meta name="dcterms.type" content="${escapeHtml(opts.pageMeta.diataxis || opts.pageMeta.docType || "")}" />` : ""}
  ${opts.pageMeta?.canonicalDocsUrl ? `<meta name="dcterms.source" content="${escapeHtml(opts.pageMeta.canonicalDocsUrl)}" />` : ""}
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <script>
    (function () {
      try {
        var params = new URLSearchParams(window.location.search);
        var qs = (params.get('ui') || params.get('skin') || '').toLowerCase();
        var defSkin = document.documentElement.getAttribute('data-default-ui-skin') || 'modern';
        if (qs === 'modern' || qs === 'classic') {
          localStorage.setItem('wiki-ui-skin', qs);
          document.documentElement.setAttribute('data-ui-skin', qs);
        } else {
          var savedSkin = (localStorage.getItem('wiki-ui-skin') || '').toLowerCase();
          document.documentElement.setAttribute('data-ui-skin', (savedSkin === 'modern' || savedSkin === 'classic') ? savedSkin : defSkin);
        }
        var m = localStorage.getItem('antora-theme-mode') || 'system';
        var dark = m === 'dark' || (m === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        if (dark) {
          document.documentElement.classList.add('dark-theme', 'skin-theme-clientpref-night');
          document.documentElement.setAttribute('data-theme', 'dark');
        } else {
          document.documentElement.setAttribute('data-theme', 'light');
        }
        var fs = localStorage.getItem('mw-font-size');
        if (fs === '0' || fs === '1' || fs === '2') {
          document.documentElement.classList.remove('vector-feature-custom-font-size-clientpref-1');
          document.documentElement.classList.add('vector-feature-custom-font-size-clientpref-' + fs);
        }
        if (localStorage.getItem('mw-content-width') === '0') {
          document.documentElement.classList.add('vector-feature-limited-width-clientpref-0');
        }
        var st = localStorage.getItem('mw-sticky-tables');
        if (st === 'on' || st === 'off') document.documentElement.setAttribute('data-sticky-tables', st);
      } catch (e) {}
    })();
  </script>
  <link rel="stylesheet" href="/assets/fonts/source-sans-3/index.css" />
  <link rel="stylesheet" href="/assets/fonts/plus-jakarta-sans/index.css" />
  <link rel="stylesheet" href="/assets/fonts/newsreader/index.css" />
  <link rel="stylesheet" href="/assets/fonts/ibm-plex-mono/400.css" />
  <link rel="stylesheet" href="/assets/fonts/ibm-plex-mono/600.css" />
  <link rel="stylesheet" href="/assets/shell/css/hybrid-shell.css" />
  <link rel="stylesheet" href="/assets/shell/css/mediawiki-vector2022.css" />
  <link rel="stylesheet" href="/assets/shell/css/sticky-tables.css" />
  <link rel="stylesheet" href="/assets/shell/css/wiki-modern.css" />
  <script type="application/ld+json">${jsonLd}</script>
  ${presetStyle}
  ${tenantStyle}
  ${customStyles}
  ${opts.extraHead || ""}
</head>
<body class="mw-hybrid-body${opts.isMainPage ? " is-main-page" : ""}" id="top">
  <a class="skip-link" href="#content">Skip to content</a>
  <header class="hybrid-topbar" role="banner">
    <div class="hybrid-topbar-inner">
      <button id="hybrid-sidebar-toggle" class="hybrid-icon-btn hybrid-sidebar-toggle" type="button" title="Contents &amp; explore" aria-label="Open contents and navigation" aria-expanded="false" aria-controls="mw-sidebar-drawer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
      </button>
      <a class="hybrid-brand" href="/wiki/Main_Page">
        <span class="hybrid-brand-mark" aria-hidden="true">${modernMeta.brandMarkSvg}</span>
        <span class="hybrid-brand-title">${escapeHtml(opts.siteName)}</span>
        <span class="hybrid-brand-sub">Hybrid Antora 3</span>
      </a>
      <nav class="hybrid-switcher" aria-label="Surface switcher">
        <a class="hybrid-switcher-link" href="${escapeHtml(opts.docsBaseUrl)}" target="_blank" rel="noopener">Docs</a>
        <a class="hybrid-switcher-link is-active" href="/wiki/Main_Page" aria-current="page">Wiki</a>
      </nav>
      <div class="hybrid-search-wrap">
        <form class="hybrid-search-form" action="/wiki/Special:Search" method="get" role="search" toolname="search_hybrid_wiki_form" tooldescription="Search wiki articles and ingested Antora 3 docs">
          <svg class="hybrid-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input id="hybrid-search-input" class="hybrid-search-input" type="search" name="q" placeholder="Search Wiki &amp; Antora Docs…" autocomplete="off" aria-label="Search Wiki and Antora Docs" />
          <kbd class="hybrid-kbd" aria-hidden="true">Ctrl K</kbd>
        </form>
        <div id="hybrid-search-dropdown" class="hybrid-search-dropdown" hidden></div>
      </div>
      <div class="hybrid-actions">
        <div class="wiki-ui-switcher" role="group" aria-label="Wiki interface theme">
          <button type="button" class="wiki-ui-switcher-btn${initialSkin === "modern" ? " is-active" : ""}" data-ui-skin-btn="modern" aria-pressed="${initialSkin === "modern" ? "true" : "false"}">Modern</button>
          <button type="button" class="wiki-ui-switcher-btn${initialSkin === "classic" ? " is-active" : ""}" data-ui-skin-btn="classic" aria-pressed="${initialSkin === "classic" ? "true" : "false"}">Classic</button>
        </div>
        <a class="hybrid-btn hybrid-btn-primary" href="/wiki/Special:NewPage">+ New</a>
        <button id="hybrid-theme-toggle" class="hybrid-icon-btn" type="button" title="Toggle light/dark theme" aria-label="Toggle light/dark theme" aria-pressed="false">
          <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
        <div class="wiki-prefs-wrap">
          <button id="wiki-prefs-toggle" class="hybrid-icon-btn" type="button" title="Reading preferences &amp; tools" aria-label="Reading preferences and tools" aria-expanded="false" aria-controls="wiki-prefs-popover">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>
          </button>
          <div id="wiki-prefs-popover" class="wiki-prefs-popover" role="dialog" aria-label="Reading preferences" hidden>
            <p class="wiki-prefs-heading">Reading Preferences</p>
            <div class="wiki-prefs-mobile-actions">
              <a class="hybrid-btn" href="/wiki/Special:Settings">Settings</a>
              ${authControl}
            </div>
            <div class="wiki-prefs-group">
              <span class="wiki-prefs-label">Interface</span>
              <div class="wiki-prefs-seg">
                <label class="${initialSkin === "modern" ? "is-selected" : ""}"><input type="radio" name="mw-ui-skin-pop" value="modern"${initialSkin === "modern" ? " checked" : ""} /> Modern</label>
                <label class="${initialSkin === "classic" ? "is-selected" : ""}"><input type="radio" name="mw-ui-skin-pop" value="classic"${initialSkin === "classic" ? " checked" : ""} /> Classic</label>
              </div>
            </div>
            <div class="wiki-prefs-group">
              <span class="wiki-prefs-label">Text size</span>
              <div class="wiki-prefs-seg">
                <label><input type="radio" name="mw-font-size-pop" value="0" /> Small</label>
                <label class="is-selected"><input type="radio" name="mw-font-size-pop" value="1" checked /> Std</label>
                <label><input type="radio" name="mw-font-size-pop" value="2" /> Large</label>
              </div>
            </div>
            <div class="wiki-prefs-group">
              <span class="wiki-prefs-label">Width</span>
              <div class="wiki-prefs-seg">
                <label class="is-selected"><input type="radio" name="mw-content-width-pop" value="1" checked /> Standard</label>
                <label><input type="radio" name="mw-content-width-pop" value="0" /> Wide</label>
              </div>
            </div>
            <div class="wiki-prefs-group">
              <span class="wiki-prefs-label">Color</span>
              <div class="wiki-prefs-seg">
                <label class="is-selected"><input type="radio" name="mw-theme-pop" value="system" checked /> Auto</label>
                <label><input type="radio" name="mw-theme-pop" value="light" /> Light</label>
                <label><input type="radio" name="mw-theme-pop" value="dark" /> Dark</label>
              </div>
            </div>
            <label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.78rem;cursor:pointer;">
              <input type="checkbox" id="wiki-modern-sticky-toggle" checked /> Sticky table headers
            </label>
            <div class="wiki-prefs-tools">
              <p class="wiki-prefs-heading" style="margin-bottom:0.15rem;">Quick Tools</p>
              <a href="/wiki/Special:RecentChanges">Recent changes</a>
              <a href="/wiki/Special:PendingChanges">Pending changes${pendingBadge}</a>
              <a href="/wiki/Special:AntoraBridge">Antora bridge</a>
              <a href="/wiki/Special:AllPages">All pages</a>
              <a href="/wiki/Special:Categories">Categories</a>
              <a href="/wiki/Special:ApiSandbox">API sandbox</a>
            </div>
          </div>
        </div>
        <a class="hybrid-icon-btn hybrid-action-settings" href="/wiki/Special:Settings" title="Settings &amp; Backups" aria-label="Settings and Backups">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </a>
        <span class="hybrid-action-auth">${authControl}</span>
      </div>
    </div>
  </header>

  ${mainPageHeroHtml}

  <div class="hybrid-container">
    <div class="hybrid-container-card">
      <div class="mw-page-container">
        <div class="mw-page-container-inner">
          <aside id="mw-sidebar-drawer" class="vector-column-start" aria-label="Contents and navigation">
            <div class="mw-sidebar-drawer-header">
              <span class="mw-sidebar-drawer-title">Contents &amp; Explore</span>
              <button type="button" id="mw-sidebar-close" class="hybrid-icon-btn" aria-label="Close navigation">&times;</button>
            </div>
            <div class="vector-sidebar-tabs" role="tablist">
              <button type="button" class="vector-sidebar-tab is-active" data-sidebar-tab="toc" role="tab" aria-selected="true" aria-controls="sidebar-panel-toc" id="sidebar-tab-toc">Contents</button>
              <button type="button" class="vector-sidebar-tab" data-sidebar-tab="tree" role="tab" aria-selected="false" aria-controls="sidebar-panel-tree" id="sidebar-tab-tree">Explore</button>
            </div>
            <div data-sidebar-panel="toc" id="sidebar-panel-toc" role="tabpanel" aria-labelledby="sidebar-tab-toc">
              ${tocHtml}
            </div>
            <div data-sidebar-panel="tree" id="sidebar-panel-tree" role="tabpanel" aria-labelledby="sidebar-tab-tree" hidden>
              ${opts.treePages ? renderPageTree(opts.treePages, opts.currentSlug) : ""}
              <div class="mw-tree-ns">
                <div class="mw-tree-ns-title">Special</div>
                <ul class="mw-tree-list">
                  <li><a href="/wiki/Special:RecentChanges">Recent changes</a></li>
                  <li><a href="/wiki/Special:PendingChanges">Pending changes${pendingBadge}</a></li>
                  <li><a href="/wiki/Special:AllPages">All pages</a></li>
                  <li><a href="/wiki/Special:Categories">Categories</a></li>
                  <li><a href="/wiki/Special:AntoraBridge">Antora Bridge</a></li>
                  <li><a href="/wiki/Special:WantedPages">Wanted pages</a></li>
                  <li><a href="/wiki/Special:ApiSandbox">API Sandbox</a></li>
                  <li><a href="/wiki/Special:Settings">Settings &amp; Backup</a></li>
                </ul>
              </div>
            </div>
          </aside>

          <main class="mw-content-container" id="content">
            ${opts.bodyHtml}
          </main>

          <aside class="vector-column-end" aria-label="Appearance and tools">
            <section class="vector-rail-section">
              <h2 class="vector-rail-heading">Appearance</h2>
              <div class="vector-appearance-group">
                <span class="vector-appearance-label">Text</span>
                <div class="vector-appearance-options">
                  <label><input type="radio" name="mw-font-size" value="0" /> Small</label>
                  <label><input type="radio" name="mw-font-size" value="1" checked /> Standard</label>
                  <label><input type="radio" name="mw-font-size" value="2" /> Large</label>
                </div>
              </div>
              <div class="vector-appearance-group">
                <span class="vector-appearance-label">Width</span>
                <div class="vector-appearance-options">
                  <label><input type="radio" name="mw-content-width" value="1" checked /> Standard</label>
                  <label><input type="radio" name="mw-content-width" value="0" /> Wide</label>
                </div>
              </div>
              <div class="vector-appearance-group">
                <span class="vector-appearance-label">Interface</span>
                <div class="vector-appearance-options">
                  <label><input type="radio" name="mw-ui-skin" value="modern"${initialSkin === "modern" ? " checked" : ""} /> Modern</label>
                  <label><input type="radio" name="mw-ui-skin" value="classic"${initialSkin === "classic" ? " checked" : ""} /> Classic (Vector 2022)</label>
                </div>
              </div>
              <div class="vector-appearance-group">
                <span class="vector-appearance-label">Color</span>
                <div class="vector-appearance-options">
                  <label><input type="radio" name="mw-theme" value="system" checked /> Automatic</label>
                  <label><input type="radio" name="mw-theme" value="light" /> Light</label>
                  <label><input type="radio" name="mw-theme" value="dark" /> Dark</label>
                </div>
              </div>
              <div class="vector-appearance-group">
                <label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.8rem;cursor:pointer;">
                  <input type="checkbox" id="mw-sticky-tables-toggle" checked /> Sticky table headers
                </label>
              </div>
            </section>
            <section class="vector-rail-section">
              <h2 class="vector-rail-heading">Tools</h2>
              <ul class="vector-tools-list">
                <li><a href="/wiki/Special:RecentChanges">Recent changes</a></li>
                <li><a href="/wiki/Special:PendingChanges">Pending changes${pendingBadge}</a></li>
                <li><a href="/wiki/Special:AllPages">All pages</a></li>
                <li><a href="/wiki/Special:Categories">Categories</a></li>
                <li><a href="/wiki/Special:Random">Random page</a></li>
                <li><a href="/wiki/Special:AntoraBridge">Antora bridge</a></li>
                <li><a href="/wiki/Special:Files">Uploaded files</a></li>
                <li><a href="/wiki/Special:Export">Export / Import</a></li>
                <li><a href="/wiki/Special:Statistics">Statistics</a></li>
                <li><a href="/wiki/Special:ApiSandbox">API sandbox</a></li>
                <li><a href="/wiki/Special:Settings">Settings &amp; backup</a></li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  </div>

  <div id="mw-sidebar-backdrop" class="mw-sidebar-backdrop" hidden></div>

  <footer class="hybrid-footer" role="contentinfo">
    <div>
      <div><strong>${escapeHtml(opts.siteName)}</strong> &middot; Dual-skin hybrid wiki (Modern + Vector 2022) backed by SQLite/D1 + scheduled Git backups.</div>
      <div style="margin-top:0.25rem;">
        <a href="/wiki/Special:Version">Version</a> &middot;
        <a href="/wiki/Special:Settings">Backup settings</a> &middot;
        <a href="/api/v1/openapi.json">OpenAPI</a> &middot;
        <a href="/w/api.php?action=query&amp;meta=siteinfo&amp;format=json">Action API</a> &middot;
        <a href="/sitemap.xml">Sitemap</a>
      </div>
    </div>
    <div>
      <p class="hybrid-footer-related-label">Related organizations</p>
      <div class="hybrid-footer-links">
        ${partnerHtml}
      </div>
    </div>
  </footer>

  <script src="/assets/shell/js/sticky-tables.js"></script>
  <script src="/assets/shell/js/hybrid-shell.js"></script>
  ${opts.extraScripts || ""}
</body>
</html>`;
}
