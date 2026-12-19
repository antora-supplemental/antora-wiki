import { escapeHtml, parseTitle, slugToHref } from "@antora-supplemental/wikitext-engine";
import type { PageRow, RevisionRow } from "../db/repository.js";

export function renderArticleBody(opts: {
  page: PageRow;
  latestRev: RevisionRow | null;
  talkExists: boolean;
  subjectExists: boolean;
  siteName: string;
  canEdit: boolean;
  redirectedFrom?: string | null;
  backlinksCount: number;
  antoraDocsUrl: string;
}): string {
  const parsed = parseTitle(opts.page.full_title);
  const categories: string[] = safeJson(opts.page.categories_json, []);
  const antoraRefs: Array<{ coord: string; kind: string; section?: string }> = safeJson(opts.page.antora_refs_json, []);

  const titleHtml = parsed.namespaceName
    ? `<span class="mw-page-title-namespace">${escapeHtml(parsed.namespaceName)}:</span>${escapeHtml(parsed.title)}`
    : escapeHtml(parsed.title);

  const modelBadge =
    opts.page.content_model !== "wikitext"
      ? `<span class="hybrid-badge hybrid-badge-docs">${escapeHtml(opts.page.content_model)}</span>`
      : "";

  const statusBadge = parsed.namespace === 100
    ? `<span class="hybrid-badge hybrid-badge-docs">Docs Bridge</span>`
    : `<span class="hybrid-badge hybrid-badge-live">Live Wiki</span>`;

  const redirectNotice = opts.redirectedFrom
    ? `<div id="contentSub">(Redirected from <a href="${slugToHref(opts.redirectedFrom)}?redirect=no">${escapeHtml(opts.redirectedFrom.replace(/_/g, " "))}</a>)</div>`
    : opts.page.is_redirect && opts.page.redirect_target
      ? `<div id="contentSub">Redirect page &rarr; <a href="${slugToHref(opts.page.redirect_target)}">${escapeHtml(opts.page.redirect_target)}</a></div>`
      : "";

  const editHref = `${slugToHref(opts.page.slug)}?action=edit`;
  const histHref = `${slugToHref(opts.page.slug)}?action=history`;
  const talkHref = slugToHref(parsed.talkTitle);
  const subjHref = slugToHref(parsed.subjectTitle);
  const wlHref = `/wiki/Special:WhatLinksHere?target=${encodeURIComponent(opts.page.slug)}`;

  const catHtml = categories.length
    ? `<div id="catlinks" class="catlinks" data-mw="interface"><a href="/wiki/Special:Categories">Categories</a>: <ul>${categories
        .map((c) => `<li><a href="/wiki/Category:${encodeURIComponent(c.replace(/ /g, "_"))}">${escapeHtml(c)}</a></li>`)
        .join("")}</ul></div>`
    : "";

  const antoraStrip = antoraRefs.length
    ? `<div class="mw-hybrid-refs"><div><strong>Antora 3 links on this page:</strong> ${antoraRefs
        .slice(0, 6)
        .map((r) => `<code>${escapeHtml(r.coord)}${r.section ? "#" + escapeHtml(r.section) : ""}</code>`)
        .join(" &middot; ")}</div><div><a href="/wiki/Special:AntoraBridge">Inspect bridge &amp; drift &rarr;</a></div></div>`
    : `<div class="mw-hybrid-refs"><div><strong>Hybrid info:</strong> Rev #${opts.latestRev?.id ?? 0} &middot; Updated ${escapeHtml(opts.page.updated_at.slice(0, 16).replace("T", " "))} UTC by <strong>${escapeHtml(opts.latestRev?.author_name || "System")}</strong> &middot; <a href="${wlHref}">${opts.backlinksCount} incoming link${opts.backlinksCount === 1 ? "" : "s"}</a></div><div><a href="${escapeHtml(opts.antoraDocsUrl)}" target="_blank" rel="noopener">Open Antora Docs &nearr;</a></div></div>`;

  const talkQuickReply = parsed.isTalk
    ? `<div class="mw-card" style="margin-top:1.5rem;"><h3>Add a Talk reply</h3><form method="post" action="/api/v1/pages/${encodeURIComponent(opts.page.slug)}/talk-reply" style="display:flex;flex-direction:column;gap:0.55rem;"><textarea name="message" class="mw-editor-textarea" style="min-height:6rem;border:1px solid var(--border-color-base);border-radius:6px;" placeholder="Write a reply (signature will be appended automatically)…" required></textarea><div><button class="hybrid-btn hybrid-btn-primary" type="submit">Post reply</button></div></form></div>`
    : "";

  return `<article class="mw-body">
    <div class="vector-page-titlebar">
      <h1 class="firstHeading">${titleHtml}</h1>
      <div class="vector-page-titlebar-meta">
        ${statusBadge}
        ${modelBadge}
      </div>
    </div>

    <div class="vector-page-toolbar" role="navigation" aria-label="Page actions">
      <ul class="vector-menu-tabs">
        <li class="${!parsed.isTalk ? "selected" : ""}${!opts.subjectExists && parsed.isTalk ? " new" : ""}"><a href="${subjHref}">${parsed.namespaceName && !parsed.isTalk ? escapeHtml(parsed.namespaceName) : "Article"}</a></li>
        <li class="${parsed.isTalk ? "selected" : ""}${!opts.talkExists && !parsed.isTalk ? " new" : ""}"><a href="${talkHref}">Talk</a></li>
      </ul>
      <ul class="vector-menu-tabs">
        <li class="selected"><a href="${slugToHref(opts.page.slug)}">Read</a></li>
        <li><a href="${editHref}" data-shortcut="edit">${opts.canEdit ? "Edit source" : "View source"}</a></li>
        <li><a href="${histHref}" data-shortcut="history">View history</a></li>
        <li><a href="${wlHref}">What links here</a></li>
        <li><a href="/wiki/Special:MovePage?from=${encodeURIComponent(opts.page.slug)}">Move</a></li>
      </ul>
    </div>

    <div id="siteSub">From ${escapeHtml(opts.siteName)}</div>
    ${redirectNotice}

    <div class="mw-parser-output" id="mw-content-text">
      ${opts.page.rendered_html}
    </div>

    ${catHtml}
    ${antoraStrip}
    ${talkQuickReply}
  </article>`;
}

export function renderMissingPage(title: string, canEdit: boolean): string {
  const parsed = parseTitle(title);
  const editHref = `${slugToHref(parsed.slug)}?action=edit`;
  return `<article class="mw-body">
    <div class="vector-page-titlebar">
      <h1 class="firstHeading">${escapeHtml(parsed.fullTitle)}</h1>
      <div class="vector-page-titlebar-meta"><span class="hybrid-badge hybrid-badge-warn">Does not exist</span></div>
    </div>
    <div class="mw-message-box ambox-notice" style="margin-top:1rem;">
      <div class="ambox-title">This page does not exist yet</div>
      <p>The page <strong>${escapeHtml(parsed.fullTitle)}</strong> has not been created yet.</p>
      <p style="margin-top:0.65rem;">
        <a class="hybrid-btn hybrid-btn-primary" href="${editHref}">${canEdit ? "Create this page" : "Log in to create this page"}</a>
        <a class="hybrid-btn" href="/wiki/Special:Search?q=${encodeURIComponent(parsed.title)}">Search for &ldquo;${escapeHtml(parsed.title)}&rdquo;</a>
      </p>
    </div>
  </article>`;
}

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
