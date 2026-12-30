import { escapeHtml, slugToHref } from "@antora-supplemental/wikitext-engine";
import type { AuthUser } from "../auth/auth.js";

function pageHeader(title: string, badge = "Special"): string {
  return `<div class="vector-page-titlebar"><h1 class="firstHeading">${escapeHtml(title)}</h1><div class="vector-page-titlebar-meta"><span class="hybrid-badge hybrid-badge-neutral">${escapeHtml(badge)}</span></div></div>`;
}

export function renderRecentChanges(rows: Array<{ rev_id: number; full_title: string; slug: string; author_name: string; source_kind: string; summary: string; size_delta: number; is_minor: number; created_at: string }>): string {
  const trs = rows
    .map(
      (r) => `<tr>
      <td>${escapeHtml(r.created_at.slice(0, 16).replace("T", " "))}</td>
      <td><a href="${slugToHref(r.slug)}"><strong>${escapeHtml(r.full_title)}</strong></a></td>
      <td>${escapeHtml(r.author_name)} <span class="hybrid-badge hybrid-badge-neutral">${escapeHtml(r.source_kind)}</span></td>
      <td><span class="${r.size_delta > 0 ? "mw-plusminus-pos" : r.size_delta < 0 ? "mw-plusminus-neg" : "mw-plusminus-null"}">${r.size_delta > 0 ? "+" : ""}${r.size_delta}</span></td>
      <td>${escapeHtml(r.summary || "")}</td>
      <td><a href="${slugToHref(r.slug)}?action=history">hist</a></td>
    </tr>`
    )
    .join("");
  return `<article class="mw-body">${pageHeader("Special:RecentChanges")}
    <div class="mw-table-wrap"><table class="wikitable sticky-header sortable" style="width:100%;">
      <thead><tr><th>Timestamp (UTC)</th><th>Page</th><th>Author</th><th>Delta</th><th>Summary</th><th>Log</th></tr></thead>
      <tbody>${trs || '<tr><td colspan="6">No edits yet.</td></tr>'}</tbody>
    </table></div></article>`;
}

export function renderAllPages(pages: Array<{ full_title: string; slug: string; namespace: number; content_model: string; is_redirect: number; updated_at: string }>, selectedNs?: number): string {
  const nsOpts = [
    ["", "All namespaces"], ["0", "Main"], ["1", "Talk"], ["4", "Project"], ["10", "Template"],
    ["12", "Help"], ["14", "Category"], ["100", "Docs"], ["102", "Reference"], ["104", "Guide"],
  ];
  const rows = pages
    .map(
      (p) => `<tr>
      <td><a href="${slugToHref(p.slug)}">${escapeHtml(p.full_title)}</a>${p.is_redirect ? ' <span class="hybrid-badge hybrid-badge-warn">redirect</span>' : ""}</td>
      <td><code>${escapeHtml(p.content_model)}</code></td>
      <td>${p.namespace}</td>
      <td>${escapeHtml(p.updated_at.slice(0, 10))}</td>
      <td><a href="${slugToHref(p.slug)}?action=edit">edit</a></td>
    </tr>`
    )
    .join("");
  return `<article class="mw-body">${pageHeader("Special:AllPages", `${pages.length} pages`)}
    <form method="get" action="/wiki/Special:AllPages" style="margin:0.85rem 0;display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
      <label for="ns-filter">Namespace:</label>
      <select id="ns-filter" name="ns" class="mw-select">${nsOpts.map(([v, l]) => `<option value="${v}"${String(selectedNs ?? "") === v ? " selected" : ""}>${l}</option>`).join("")}</select>
      <button type="submit" class="hybrid-btn">Filter</button>
    </form>
    <div class="mw-table-wrap"><table class="wikitable sticky-header sortable" style="width:100%;">
      <thead><tr><th>Title</th><th>Content model</th><th>NS</th><th>Updated</th><th>Action</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div></article>`;
}

export function renderCategories(cats: Array<{ category_name: string; count: number }>): string {
  const items = cats
    .map((c) => `<li><a href="/wiki/Category:${encodeURIComponent(c.category_name.replace(/ /g, "_"))}">${escapeHtml(c.category_name)}</a> (${c.count})</li>`)
    .join("");
  return `<article class="mw-body">${pageHeader("Special:Categories")}<ul>${items || "<li>No categories yet.</li>"}</ul></article>`;
}

export function renderUnifiedSearch(data: {
  query: string;
  scope: string;
  wiki: Array<{ slug: string; title: string; namespace: number; snippet: string }>;
  docs: Array<{ coord: string; title: string; component: string; url: string; snippet: string }>;
}): string {
  const wikiHtml = data.wiki
    .map(
      (h) => `<div class="mw-card"><a href="${slugToHref(h.slug)}" style="font-size:1.02rem;font-weight:700;">${escapeHtml(h.title)}</a> <span class="hybrid-badge hybrid-badge-live">Wiki</span><p style="margin:0.3rem 0 0;font-size:0.86rem;color:var(--color-subtle);">${escapeHtml(h.snippet)}</p></div>`
    )
    .join("");
  const docsHtml = data.docs
    .map(
      (h) => `<div class="mw-card"><a href="${escapeHtml(h.url)}" target="_blank" rel="noopener" style="font-size:1.02rem;font-weight:700;">${escapeHtml(h.title)}</a> <span class="hybrid-badge hybrid-badge-docs">${escapeHtml(h.component)}</span><br><code style="font-size:0.75rem;">${escapeHtml(h.coord)}</code><p style="margin:0.3rem 0 0;font-size:0.86rem;color:var(--color-subtle);">${escapeHtml(h.snippet)}</p></div>`
    )
    .join("");

  return `<article class="mw-body">${pageHeader("Special:Search", "Unified FTS5")}
    <form method="get" action="/wiki/Special:Search" style="display:flex;gap:0.5rem;margin:0.9rem 0;flex-wrap:wrap;" toolname="special_search_form" tooldescription="Search across both live wiki pages and Antora 3 docs">
      <input class="mw-input" type="search" name="q" value="${escapeHtml(data.query)}" placeholder="Search Wiki &amp; Antora 3 Docs…" aria-label="Search query" style="flex:1 1 12rem;min-width:0;width:100%;" />
      <select name="scope" class="mw-select" aria-label="Search scope">
        <option value="all"${data.scope === "all" ? " selected" : ""}>All sources (Wiki + Docs)</option>
        <option value="wiki"${data.scope === "wiki" ? " selected" : ""}>Live Wiki only</option>
        <option value="docs"${data.scope === "docs" ? " selected" : ""}>Antora 3 Docs only</option>
      </select>
      <button type="submit" class="hybrid-btn hybrid-btn-primary">Search</button>
    </form>
    ${data.query ? `<h2>Live Wiki (${data.wiki.length})</h2>${wikiHtml || '<p>No wiki matches. <a href="/wiki/' + encodeURIComponent(data.query.replace(/ /g, "_")) + '?action=edit">Create &ldquo;' + escapeHtml(data.query) + '&rdquo;</a></p>'}
    <h2>Antora 3 Docs (${data.docs.length})</h2>${docsHtml || "<p>No ingested Antora docs matches.</p>"}` : "<p>Enter a query to search across both live wiki pages and ingested Antora 3 documentation.</p>"}
  </article>`;
}

export function renderAntoraBridge(opts: {
  manifests: Array<{ manifest_version: string; site_title: string; site_url: string; antora_version: string; page_count: number; is_active: number; ingested_at: string }>;
  pages: Array<{ coord: string; component: string; version: string; title: string; url: string }>;
  drifted: Array<{ page_slug: string; doc_coord: string; section: string; status: string }>;
}): string {
  const mRows = opts.manifests
    .map(
      (m) => `<tr><td><code>${escapeHtml(m.manifest_version.slice(0, 14))}</code> ${m.is_active ? '<span class="hybrid-badge hybrid-badge-live">active</span>' : ""}</td><td>${escapeHtml(m.site_title)}</td><td><a class="external" href="${escapeHtml(m.site_url)}" target="_blank" rel="noopener">${escapeHtml(m.site_url)}</a></td><td>${m.page_count}</td><td>${escapeHtml(m.ingested_at.slice(0, 16).replace("T", " "))}</td></tr>`
    )
    .join("");
  const dRows = opts.drifted
    .map(
      (d) => `<tr><td><a href="${slugToHref(d.page_slug)}">${escapeHtml(d.page_slug)}</a></td><td><code>${escapeHtml(d.doc_coord)}${d.section ? "#" + escapeHtml(d.section) : ""}</code></td><td><span class="hybrid-badge hybrid-badge-warn">${escapeHtml(d.status)}</span></td></tr>`
    )
    .join("");
  const pRows = opts.pages
    .map(
      (p) => `<tr><td><code>${escapeHtml(p.coord)}</code></td><td>${escapeHtml(p.component)}</td><td><a class="external" href="${escapeHtml(p.url)}" target="_blank" rel="noopener">${escapeHtml(p.title)}</a></td><td><code>{{#antora:${escapeHtml(p.coord)}}}</code></td></tr>`
    )
    .join("");

  return `<article class="mw-body">${pageHeader("Special:AntoraBridge", "Two-Turn Exchange")}
    <p>Ingested immutable Antora 3 manifests power bidirectional cross-links (<code>[[docs:coord]]</code>), live fragment transclusion (<code>{{#antora:coord}}</code>), unified FTS5 search, and reference-drift detection.</p>
    <h2>Manifests</h2>
    <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
      <thead><tr><th>Version</th><th>Site</th><th>Base URL</th><th>Pages</th><th>Ingested (UTC)</th></tr></thead>
      <tbody>${mRows || '<tr><td colspan="5">No Antora manifest ingested yet. Run <code>antora-wiki antora-sync &lt;site-dir&gt;</code>.</td></tr>'}</tbody>
    </table></div>
    <h2>Reference Drift Queue (${opts.drifted.length})</h2>
    <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
      <thead><tr><th>Wiki Page</th><th>Antora Coordinate</th><th>Status</th></tr></thead>
      <tbody>${dRows || '<tr><td colspan="3">All wiki &rarr; Antora references resolve cleanly!</td></tr>'}</tbody>
    </table></div>
    <h2>Indexed Antora 3 Pages (${opts.pages.length})</h2>
    <div class="mw-table-wrap"><table class="wikitable sticky-header sortable" style="width:100%;">
      <thead><tr><th>Coordinate</th><th>Component</th><th>Title</th><th>Transclude Syntax</th></tr></thead>
      <tbody>${pRows || '<tr><td colspan="4">No pages indexed yet.</td></tr>'}</tbody>
    </table></div></article>`;
}

export function renderSettingsPage(opts: {
  settings: Record<string, string>;
  backups: Array<{ id: number; trigger_kind: string; target: string; status: string; commit_sha: string | null; page_count: number; duration_ms: number; message: string; created_at: string }>;
  tokens: Array<{ id: number; label: string; token_prefix: string; role: string; last_used_at: string | null; revoked_at: string | null }>;
  auth: AuthUser;
  hasGitHubToken: boolean;
  hasS3Creds: boolean;
  themePreset?: string;
  defaultUiSkin?: "modern" | "classic";
  envBackupRepo?: string;
  pendingCount?: number;
  flash?: string;
  newToken?: string;
}): string {
  const s = opts.settings;
  const effectivePolicy =
    s.edit_policy === "auth-required" ? "members-only" : s.edit_policy || "members-only";
  const effectiveBackupRepo = (s.backup_repo || opts.envBackupRepo || "").trim();
  const exampleRepo = (opts.themePreset || "").toLowerCase().includes("devcentr")
    ? "dev-centr/wiki-backups"
    : "antora-supplemental/wiki-backups";
  const bRows = opts.backups
    .map(
      (b) => `<tr><td>${escapeHtml(b.created_at.slice(0, 16).replace("T", " "))}</td><td>${escapeHtml(b.trigger_kind)}</td><td><span class="hybrid-badge ${b.status === "ok" ? "hybrid-badge-live" : b.status === "skipped" ? "hybrid-badge-warn" : "hybrid-badge-danger"}">${escapeHtml(b.status)}</span></td><td>${b.page_count}</td><td><code>${escapeHtml(b.commit_sha?.slice(0, 8) || "—")}</code></td><td>${escapeHtml(b.message)}</td></tr>`
    )
    .join("");
  const tRows = opts.tokens
    .map(
      (t) => `<tr><td>${escapeHtml(t.label)}</td><td><code>${escapeHtml(t.token_prefix)}…</code></td><td>${escapeHtml(t.role)}</td><td>${escapeHtml(t.last_used_at?.slice(0, 16) || "never")}</td><td>${t.revoked_at ? "revoked" : `<form method="post" action="/special/tokens/${t.id}/revoke" style="margin:0"><button class="mw-tool-btn" type="submit">Revoke</button></form>`}</td></tr>`
    )
    .join("");

  const canAdmin = opts.auth.role === "admin";

  return `<article class="mw-body">${pageHeader("Special:Settings", "Options & Backups")}
    ${opts.flash ? `<div class="mw-message-box mw-message-box-success"><p>${escapeHtml(opts.flash)}</p></div>` : ""}
    ${opts.newToken ? `<div class="mw-message-box mw-message-box-warning"><div class="ambox-title">Copy your new API token now (shown once)</div><p><code>${escapeHtml(opts.newToken)}</code></p></div>` : ""}

    <div class="mw-message-box ambox-notice">
      <div class="ambox-title">Storage architecture</div>
      <p>Live reads &amp; mutations run against <strong>SQLite / Cloudflare D1</strong> (not Git) for sub-20ms speed and FTS5 search. Git is used strictly as <strong>scheduled backup storage</strong>.</p>
    </div>

    ${!canAdmin ? `<div class="mw-message-box mw-message-box-warning"><p>Sign in as an administrator at <a href="/wiki/Special:Login">Special:Login</a> to modify settings, trigger backups, or mint API tokens.</p></div>` : ""}

    <form method="post" action="/special/settings" class="mw-card" style="display:grid;gap:0.75rem;max-width:46rem;">
      <h2 style="margin:0;">General &amp; Git Backup Settings</h2>
      <label style="display:grid;gap:0.2rem;"><span>Site name</span><input class="mw-input" name="site_name" value="${escapeHtml(s.site_name)}" ${canAdmin ? "" : "disabled"} /></label>
      <label style="display:grid;gap:0.2rem;"><span>Linked Antora 3 Docs URL</span><input class="mw-input" name="docs_base_url" value="${escapeHtml(s.docs_base_url)}" ${canAdmin ? "" : "disabled"} /></label>
      <div class="mw-form-grid-2">
        <label style="display:grid;gap:0.2rem;"><span>Default interface theme</span>
          <select class="mw-select" name="default_ui_skin" ${canAdmin ? "" : "disabled"}>
            <option value="modern"${(opts.defaultUiSkin || s.default_ui_skin || "modern") !== "classic" ? " selected" : ""}>Modern (clean Fluent layout — default)</option>
            <option value="classic"${(opts.defaultUiSkin || s.default_ui_skin || "modern") === "classic" ? " selected" : ""}>Classic (MediaWiki Vector 2022)</option>
          </select>
        </label>
        <label style="display:grid;gap:0.2rem;"><span>Sticky table headers default</span>
          <select class="mw-select" name="sticky_tables_default" ${canAdmin ? "" : "disabled"}>
            <option value="on"${s.sticky_tables_default !== "off" ? " selected" : ""}>Enabled (default)</option>
            <option value="off"${s.sticky_tables_default === "off" ? " selected" : ""}>Opt-in per table</option>
          </select>
        </label>
      </div>
      <label style="display:grid;gap:0.2rem;"><span>Edit policy</span>
        <select class="mw-select" name="edit_policy" ${canAdmin ? "" : "disabled"}>
          <option value="members-only"${effectivePolicy === "members-only" ? " selected" : ""}>Members only (org members, local accounts &amp; API tokens)</option>
          <option value="moderated-community"${effectivePolicy === "moderated-community" ? " selected" : ""}>Moderated community (org stewards live; public OIDC/GitHub edits reviewed)</option>
          <option value="github-authenticated"${effectivePolicy === "github-authenticated" ? " selected" : ""}>Any signed-in user (local or OIDC/GitHub)</option>
          <option value="open"${effectivePolicy === "open" ? " selected" : ""}>Open wiki (anyone, including anonymous visitors)</option>
        </select>
      </label>
      <label style="display:grid;gap:0.2rem;"><span>Preferred page format (content model)</span>
        <select class="mw-select" name="default_content_model" ${canAdmin ? "" : "disabled"}>
          <option value="wikitext"${(s.default_content_model || "wikitext") === "wikitext" ? " selected" : ""}>MediaWiki Wikitext (default — full templates, transclusions &amp; section editing)</option>
          <option value="centrmark"${s.default_content_model === "centrmark" ? " selected" : ""}>CentrMark (.cmk)</option>
          <option value="asciidoc"${s.default_content_model === "asciidoc" ? " selected" : ""}>AsciiDoc (Antora)</option>
          <option value="markdown"${s.default_content_model === "markdown" ? " selected" : ""}>Markdown (GFM + Wikilinks)</option>
        </select>
        <span style="font-size:0.76rem;color:var(--color-subtle);">New pages default to this format. Opening or creating a page in a different format shows a mismatch warning in the editor.</span>
      </label>
      <div class="mw-form-grid-2">
        <label style="display:grid;gap:0.2rem;"><span>Automated Git backup schedule</span>
          <select class="mw-select" name="backup_schedule" ${canAdmin ? "" : "disabled"}>
            <option value="off"${s.backup_schedule === "off" ? " selected" : ""}>Off (manual only)</option>
            <option value="daily"${s.backup_schedule === "daily" ? " selected" : ""}>Daily (via hourly cron check)</option>
            <option value="weekly"${s.backup_schedule === "weekly" ? " selected" : ""}>Weekly (via hourly cron check)</option>
          </select>
        </label>
        <label style="display:grid;gap:0.2rem;"><span>Backup branch</span><input class="mw-input" name="backup_branch" value="${escapeHtml(s.backup_branch)}" ${canAdmin ? "" : "disabled"} /></label>
      </div>
      <div class="mw-form-grid-2">
        <label style="display:grid;gap:0.2rem;"><span>GitHub backup repo (<code>owner/repo</code>)</span><input class="mw-input" name="backup_repo" placeholder="Example: ${escapeHtml(exampleRepo)}" value="${escapeHtml(s.backup_repo)}" ${canAdmin ? "" : "disabled"} /><span style="font-size:0.76rem;color:var(--color-subtle);">${effectiveBackupRepo ? `Active target: <strong>${escapeHtml(effectiveBackupRepo)}</strong>` : "<strong>Unconfigured (empty):</strong> placeholder text is an example only — type <code>owner/repo</code> and click Save settings."}</span></label>
        <label style="display:grid;gap:0.2rem;"><span>Repo path prefix</span><input class="mw-input" name="backup_path_prefix" value="${escapeHtml(s.backup_path_prefix)}" ${canAdmin ? "" : "disabled"} /></label>
      </div>
      <p style="margin:0;font-size:0.82rem;color:var(--color-subtle);">
        Theme preset: <strong>${escapeHtml(opts.themePreset || "devcentr")}</strong> &middot;
        Default UI skin: <strong>${escapeHtml(opts.defaultUiSkin || s.default_ui_skin || "modern")}</strong> &middot;
        Pending review queue: <a href="/wiki/Special:PendingChanges"><strong>${opts.pendingCount ?? 0} pending</strong></a> &middot;
        <code>GITHUB_BACKUP_TOKEN</code> secret: <strong>${opts.hasGitHubToken ? "Configured" : "Not set"}</strong> &middot;
        Backblaze B2 / S3 creds: <strong>${opts.hasS3Creds ? "Configured" : "Using built-in D1 media store"}</strong> &middot;
        Last backup: <strong>${escapeHtml(s.last_backup_at || "Never")}</strong>
      </p>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
        <button type="submit" class="hybrid-btn hybrid-btn-primary" ${canAdmin ? "" : "disabled"}>Save settings</button>
        <a class="hybrid-btn" href="/api/v1/backup/download">Download backup archive (.json)</a>
      </div>
    </form>

    <div style="margin:0.85rem 0;display:flex;gap:0.5rem;">
      <form method="post" action="/special/backup/run" style="margin:0"><button type="submit" class="hybrid-btn" ${canAdmin ? "" : "disabled"}>Run Git backup now</button></form>
    </div>

    <h2>Backup History</h2>
    <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
      <thead><tr><th>When (UTC)</th><th>Trigger</th><th>Status</th><th>Pages</th><th>Commit</th><th>Message</th></tr></thead>
      <tbody>${bRows || '<tr><td colspan="6">No backup runs recorded yet.</td></tr>'}</tbody>
    </table></div>

    <h2>Agent &amp; CLI API Tokens</h2>
    ${canAdmin ? `<form method="post" action="/special/tokens" style="display:flex;gap:0.5rem;margin-bottom:0.75rem;flex-wrap:wrap;">
      <input class="mw-input" name="label" placeholder="Token label (e.g., cursor-agent)" aria-label="Token label" required />
      <select class="mw-select" name="role" aria-label="Token role"><option value="agent">agent (edit &amp; sync)</option><option value="admin">admin (full access)</option></select>
      <button type="submit" class="hybrid-btn hybrid-btn-primary">Create token</button>
    </form>` : ""}
    <div class="mw-table-wrap"><table class="wikitable" style="width:100%;">
      <thead><tr><th>Label</th><th>Prefix</th><th>Role</th><th>Last used</th><th>Action</th></tr></thead>
      <tbody>${tRows || '<tr><td colspan="5">No database tokens minted yet. Bootstrap <code>WIKI_API_TOKEN</code> secret may also be used.</td></tr>'}</tbody>
    </table></div></article>`;
}

export function renderPendingChangesPage(opts: {
  items: Array<{
    id: number;
    page_slug: string;
    full_title: string;
    content_model: string;
    summary: string;
    author_name: string;
    author_provider: string;
    status: string;
    reviewed_by: string | null;
    review_note: string;
    created_at: string;
    diffHtml: string;
  }>;
  canReview: boolean;
  flash?: string;
}): string {
  const pendingCount = opts.items.filter((i) => i.status === "pending").length;
  const cards = opts.items
    .map(
      (item) => `<div class="mw-card" style="margin-bottom:0.9rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.45rem;">
          <div>
            <a href="${slugToHref(item.page_slug)}"><strong>${escapeHtml(item.full_title)}</strong></a>
            <span class="hybrid-badge ${item.status === "pending" ? "hybrid-badge-warn" : item.status === "approved" ? "hybrid-badge-live" : "hybrid-badge-danger"}">${escapeHtml(item.status)}</span>
            <span class="hybrid-badge hybrid-badge-neutral">${escapeHtml(item.content_model)}</span>
          </div>
          <div style="font-size:0.8rem;color:var(--color-subtle);">
            by <strong>${escapeHtml(item.author_name)}</strong> (${escapeHtml(item.author_provider)}) &middot; ${escapeHtml(item.created_at.slice(0, 16).replace("T", " "))} UTC
          </div>
        </div>
        ${item.summary ? `<p style="margin:0.25rem 0 0.55rem;font-size:0.88rem;"><em>Summary:</em> ${escapeHtml(item.summary)}</p>` : ""}
        <div style="overflow-x:auto;margin-bottom:0.65rem;">${item.diffHtml}</div>
        ${
          item.status === "pending" && opts.canReview
            ? `<div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
                <form method="post" action="/special/pending/${item.id}/approve" style="display:flex;gap:0.4rem;margin:0;flex-wrap:wrap;width:100%;">
                  <input class="mw-input" name="note" placeholder="Optional approval note" aria-label="Approval note" style="flex:1 1 10rem;min-width:0;" />
                  <button type="submit" class="hybrid-btn hybrid-btn-primary">Approve &amp; publish</button>
                </form>
                <form method="post" action="/special/pending/${item.id}/reject" style="display:flex;gap:0.4rem;margin:0;flex-wrap:wrap;width:100%;">
                  <input class="mw-input" name="note" placeholder="Reason for rejecting" aria-label="Rejection reason" style="flex:1 1 10rem;min-width:0;" />
                  <button type="submit" class="hybrid-btn">Reject</button>
                </form>
              </div>`
            : item.reviewed_by
              ? `<p style="margin:0;font-size:0.8rem;color:var(--color-subtle);">Reviewed by <strong>${escapeHtml(item.reviewed_by)}</strong>${item.review_note ? ` — ${escapeHtml(item.review_note)}` : ""}</p>`
              : ""
        }
      </div>`
    )
    .join("");

  return `<article class="mw-body">${pageHeader("Special:PendingChanges", `${pendingCount} pending`)}
    ${opts.flash ? `<div class="mw-message-box mw-message-box-success"><p>${escapeHtml(opts.flash)}</p></div>` : ""}
    <div class="mw-message-box ambox-notice">
      <div class="ambox-title">FlaggedRevs-style Community Stewardship</div>
      <p>When edit policy is set to <strong>Moderated community</strong> in <a href="/wiki/Special:Settings">Special:Settings</a>, edits from public signed-in contributors (e.g., outside GitHub org membership) land here for quick side-by-side diff review while org members and trusted stewards publish immediately.</p>
    </div>
    ${cards || `<div class="mw-card"><p style="margin:0;">No pending or recent community edits in the queue.</p></div>`}
  </article>`;
}

export function renderLoginPage(opts: {
  hasUsers: boolean;
  oidcEnabled: boolean;
  error?: string;
  notice?: string;
  resetToken?: string;
}): string {
  return `<article class="mw-body">${pageHeader("Special:Login", "Account & Reset")}
    ${opts.error ? `<div class="mw-message-box mw-message-box-error"><p>${escapeHtml(opts.error)}</p></div>` : ""}
    ${opts.notice ? `<div class="mw-message-box mw-message-box-success"><p>${escapeHtml(opts.notice)}</p></div>` : ""}

    <div class="mw-grid-cards" style="max-width:52rem;">
      <div class="mw-card">
        <h3>${opts.hasUsers ? "Sign in" : "Create initial admin account"}</h3>
        <form method="post" action="${opts.hasUsers ? "/special/login" : "/special/signup"}" style="display:grid;gap:0.55rem;" toolname="wiki_login_form" tooldescription="Sign in to the wiki">
          <label style="display:grid;gap:0.2rem;"><span>Username</span><input class="mw-input" name="username" required autocomplete="username" /></label>
          ${!opts.hasUsers ? '<label style="display:grid;gap:0.2rem;"><span>Email</span><input class="mw-input" type="email" name="email" required /></label>' : ""}
          <label style="display:grid;gap:0.2rem;"><span>Password</span><input class="mw-input" type="password" name="password" required minlength="8" autocomplete="${opts.hasUsers ? "current-password" : "new-password"}" /></label>
          <button type="submit" class="hybrid-btn hybrid-btn-primary">${opts.hasUsers ? "Log in" : "Create admin &amp; log in"}</button>
        </form>
        ${opts.oidcEnabled ? `<div style="margin-top:0.8rem;border-top:1px solid var(--border-color-muted);padding-top:0.8rem;"><a class="hybrid-btn" style="width:100%;" href="/auth/oidc/start">Sign in with DevCentr OIDC</a></div>` : ""}
      </div>

      <div class="mw-card">
        <h3>Reset password</h3>
        <p style="font-size:0.82rem;color:var(--color-subtle);margin-top:0;">Enter your email or username to request a single-use reset token (revokes all other sessions once used).</p>
        <form method="post" action="/special/login/reset-request" style="display:grid;gap:0.55rem;">
          <label style="display:grid;gap:0.2rem;"><span>Username or email</span><input class="mw-input" name="identifier" required /></label>
          <button type="submit" class="hybrid-btn">Request reset</button>
        </form>
        ${opts.resetToken ? `<hr /><form method="post" action="/special/login/reset-confirm" style="display:grid;gap:0.55rem;">
          <input type="hidden" name="token" value="${escapeHtml(opts.resetToken)}" />
          <label style="display:grid;gap:0.2rem;"><span>New password</span><input class="mw-input" type="password" name="password" minlength="8" required /></label>
          <button type="submit" class="hybrid-btn hybrid-btn-primary">Confirm password reset</button>
        </form>` : `<hr /><form method="post" action="/special/login/reset-confirm" style="display:grid;gap:0.55rem;">
          <label style="display:grid;gap:0.2rem;"><span>Reset token</span><input class="mw-input" name="token" placeholder="Paste single-use token" required /></label>
          <label style="display:grid;gap:0.2rem;"><span>New password</span><input class="mw-input" type="password" name="password" minlength="8" required /></label>
          <button type="submit" class="hybrid-btn">Reset with token</button>
        </form>`}
      </div>
    </div></article>`;
}

export function renderApiSandbox(publicUrl: string): string {
  const base = publicUrl.replace(/\/$/, "");
  return `<article class="mw-body">${pageHeader("Special:ApiSandbox", "REST + Action API")}
    <p>Explore both the modern JSON REST API (<code>/api/v1/*</code>) and the MediaWiki-compatible Action API (<code>/w/api.php</code>).</p>
    <p><a class="hybrid-btn hybrid-btn-primary" href="/api/v1/openapi.json" target="_blank">OpenAPI 3.1 JSON</a> <a class="hybrid-btn" href="/w/api.php?action=query&meta=siteinfo&format=json" target="_blank">Test siteinfo</a></p>
    <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
      <thead><tr><th>Endpoint</th><th>Example command</th></tr></thead>
      <tbody>
        <tr><td><code>GET /api/v1/search</code></td><td><code>curl "${escapeHtml(base)}/api/v1/search?q=antora"</code></td></tr>
        <tr><td><code>GET /api/v1/pages/:title</code></td><td><code>curl "${escapeHtml(base)}/api/v1/pages/Main_Page"</code></td></tr>
        <tr><td><code>PUT /api/v1/pages/:title</code></td><td><code>curl -X PUT -H "Authorization: Bearer $ANTORA_WIKI_TOKEN" -H "Content-Type: application/json" -d '{"content":"Hello","summary":"Agent edit"}' "${escapeHtml(base)}/api/v1/pages/Sandbox"</code></td></tr>
        <tr><td><code>GET /api/v1/slugs</code></td><td><code>curl "${escapeHtml(base)}/api/v1/slugs"</code></td></tr>
        <tr><td><code>POST /api/v1/antora/ingest</code></td><td><code>antora-wiki antora-sync ./demo-antora/build/site</code></td></tr>
        <tr><td><code>GET /api/v1/backup/download</code></td><td><code>curl -o backup.json "${escapeHtml(base)}/api/v1/backup/download"</code></td></tr>
        <tr><td><code>GET /w/api.php</code></td><td><code>curl "${escapeHtml(base)}/w/api.php?action=query&amp;list=allpages&amp;format=json"</code></td></tr>
      </tbody>
    </table></div></article>`;
}

export function renderGraphPage(opts: {
  slices: Array<{ slug: string; name: string; description: string; edge_types: string[]; include_contextual: boolean }>;
  selectedSlice: string;
  tree: {
    slice: { slug: string; name: string; description: string };
    roots: Array<{ node: { node_key: string; display_name: string; entity_kind: string; page_slug?: string | null }; edge_type_from_parent: string | null; children: any[] }>;
    hiddenContextualEdgeCount: number;
    totalNodesInSlice: number;
  } | null;
}): string {
  const tabs = opts.slices
    .map(
      (s) =>
        `<a class="hybrid-btn${s.slug === opts.selectedSlice ? " hybrid-btn-primary" : ""}" href="/wiki/Special:Graph?slice=${encodeURIComponent(s.slug)}">${escapeHtml(s.name)}</a>`
    )
    .join(" ");

  const renderNode = (item: any): string => {
    const label = item.node.page_slug
      ? `<a href="${slugToHref(item.node.page_slug)}">${escapeHtml(item.node.display_name)}</a>`
      : `<strong>${escapeHtml(item.node.display_name)}</strong>`;
    const edge = item.edge_type_from_parent ? ` <span class="hybrid-badge hybrid-badge-neutral">${escapeHtml(item.edge_type_from_parent)}</span>` : "";
    const kind = ` <code style="font-size:0.75rem;">${escapeHtml(item.node.entity_kind)}</code>`;
    const kids = item.children?.length ? `<ul>${item.children.map(renderNode).join("")}</ul>` : "";
    return `<li>${label}${kind}${edge}${kids}</li>`;
  };

  return `<article class="mw-body">${pageHeader("Special:Graph", "Multi-Slice Projections")}
    <p>Browse the same underlying entity graph through different hierarchy slices without duplicating pages.</p>
    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin:0.85rem 0;">${tabs}</div>
    ${
      opts.tree
        ? `<p style="font-size:0.85rem;color:var(--color-subtle);">${escapeHtml(opts.tree.slice.description)} &middot; ${opts.tree.totalNodesInSlice} nodes visible &middot; ${opts.tree.hiddenContextualEdgeCount} contextual edges hidden from root tree.</p>
           <ul>${opts.tree.roots.map(renderNode).join("") || "<li>No tier-1 root anchor nodes registered for this slice yet. Seed nodes via <code>POST /api/v1/graph/nodes</code>.</li>"}</ul>`
        : "<p>Select a slice to inspect the graph projection.</p>"
    }
  </article>`;
}

export function renderFederationPage(opts: {
  descriptorUrl: string;
  publicUrl?: string;
  coreModelVersion?: string;
  permissionlessCaps?: Array<{ id: string; label: string; description: string }>;
  approvalCaps?: Array<{ id: string; label: string; description: string }>;
  subscriptions?: Array<{ slug: string; display_name: string; base_url: string; prefix: string; show_in_footer: boolean; entry_count: number; last_cursor: number; remote_model_version: string; webhook_registered: boolean }>;
  webhookCount?: number;
  peers: Array<{ slug: string; display_name: string; base_url: string; prefix: string; status: string; granted_scopes?: string[]; page_count: number; last_synced_at: string | null }>;
  handshakes: Array<{ id: string; direction: string; peer_name: string; peer_url: string; proposed_prefix: string; requested_scopes?: string[]; status: string; requester_note: string }>;
  notifications: Array<{ id: number; title: string; body: string; delivery_channel: string; delivery_status: string; created_at: string }>;
  tiers: { tier0Inbox: boolean; tier0Webhook: boolean; tier1Relay: boolean; tier1Smtp: boolean; tier2DomainMail: boolean };
  isAdmin: boolean;
}): string {
  const pub = (opts.publicUrl || "").replace(/\/$/, "");
  const subRows = (opts.subscriptions || [])
    .map(
      (s) => `<tr><td><code>${escapeHtml(s.prefix)}:</code></td><td><strong>${escapeHtml(s.display_name)}</strong><br><a href="${escapeHtml(s.base_url)}" target="_blank" rel="noopener">${escapeHtml(s.base_url)}</a></td><td>${s.entry_count}</td><td><code>${escapeHtml(s.remote_model_version || "—")}</code> (c=${s.last_cursor})</td><td>${s.webhook_registered ? '<span class="hybrid-badge hybrid-badge-live">webhook</span>' : "poll"} ${s.show_in_footer ? '<span class="hybrid-badge hybrid-badge-neutral">footer</span>' : ""}</td></tr>`
    )
    .join("");
  const peerRows = opts.peers
    .map(
      (p) => `<tr><td><code>${escapeHtml(p.prefix)}:</code></td><td><strong>${escapeHtml(p.display_name)}</strong></td><td><a href="${escapeHtml(p.base_url)}" target="_blank" rel="noopener">${escapeHtml(p.base_url)}</a></td><td>${(p.granted_scopes || ["official_partner"]).map((sc) => `<code>${escapeHtml(sc)}</code>`).join(" ")}</td><td><span class="hybrid-badge ${p.status === "active" ? "hybrid-badge-live" : "hybrid-badge-warn"}">${escapeHtml(p.status)}</span></td><td>${p.page_count}</td></tr>`
    )
    .join("");
  const hsRows = opts.handshakes
    .map(
      (h) => `<tr><td>${escapeHtml(h.direction)}</td><td>${escapeHtml(h.peer_name)} (<code>${escapeHtml(h.peer_url)}</code>)</td><td><code>${escapeHtml(h.proposed_prefix)}:</code></td><td>${(h.requested_scopes || ["official_partner"]).map((sc) => `<code>${escapeHtml(sc)}</code>`).join(" ")}</td><td><span class="hybrid-badge ${h.status === "approved" ? "hybrid-badge-live" : h.status === "pending" ? "hybrid-badge-warn" : "hybrid-badge-danger"}">${escapeHtml(h.status)}</span></td></tr>`
    )
    .join("");
  const nRows = opts.notifications
    .map(
      (n) => `<tr><td>${escapeHtml(n.created_at.slice(0, 16).replace("T", " "))}</td><td><strong>${escapeHtml(n.title)}</strong><br><span style="font-size:0.8rem;color:var(--color-subtle);">${escapeHtml(n.body)}</span></td><td><code>${escapeHtml(n.delivery_channel)}</code> (${escapeHtml(n.delivery_status)})</td></tr>`
    )
    .join("");

  return `<article class="mw-body">${pageHeader("Special:Federation", "Protocol v1.1")}
    <p>Two-layer interwiki protocol: <strong>Layer 1</strong> lets any wiki subscribe one-way to public UUID maps, Atom/RSS feeds, and challenge-verified webhooks with <strong>zero remote approval</strong>. <strong>Layer 2</strong> reserves admin-approved handshakes for trust-bearing grants like Official Partner badges, private feeds, or trusted fragment transclusion.</p>
    <p>Descriptor: <a href="${escapeHtml(opts.descriptorUrl)}" target="_blank" rel="noopener"><code>${escapeHtml(opts.descriptorUrl)}</code></a> &middot; Core model version: <code>${escapeHtml(opts.coreModelVersion || "1.0.0")}</code></p>
    <h2>Layer 1 — Public UUID Map &amp; Change Feeds (No Approval Required)</h2>
    <ul>
      <li><strong>UUID map JSON (ETag):</strong> <a href="${escapeHtml(pub)}/api/v1/federation/uuid-map"><code>/api/v1/federation/uuid-map</code></a></li>
      <li><strong>Delta cursor API:</strong> <a href="${escapeHtml(pub)}/api/v1/federation/uuid-map/changes?since=0"><code>/api/v1/federation/uuid-map/changes?since=0</code></a></li>
      <li><strong>Atom 1.0 UUID/model feed:</strong> <a href="${escapeHtml(pub)}/feeds/uuid-map.atom"><code>/feeds/uuid-map.atom</code></a></li>
      <li><strong>RSS 2.0 changes feed:</strong> <a href="${escapeHtml(pub)}/feeds/changes.rss"><code>/feeds/changes.rss</code></a></li>
      <li><strong>WebSub webhook subscribe:</strong> <code>POST /api/v1/federation/webhooks/subscribe</code> (${opts.webhookCount ?? 0} registered)</li>
    </ul>
    <h3>One-Way Subscriptions (${(opts.subscriptions || []).length})</h3>
    <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
      <thead><tr><th>Prefix</th><th>Wiki</th><th>UUIDs</th><th>Model / Cursor</th><th>Mode</th></tr></thead>
      <tbody>${subRows || '<tr><td colspan="5">No one-way UUID-map subscriptions yet.</td></tr>'}</tbody>
    </table></div>
    <h2>Layer 2 — Official Partnerships &amp; Trust Grants (Approval Required)</h2>
    <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
      <thead><tr><th>Prefix</th><th>Partner</th><th>Base URL</th><th>Granted Scopes</th><th>Status</th><th>Slugs</th></tr></thead>
      <tbody>${peerRows || '<tr><td colspan="6">No approved partnership peers yet.</td></tr>'}</tbody>
    </table></div>
    <h2>Zero-DNS Admin Notification Tiers</h2>
    <ul>
      <li><strong>Tier 0 In-App Inbox:</strong> ${opts.tiers.tier0Inbox ? "Active" : "Off"} (zero DNS)</li>
      <li><strong>Tier 0 Webhook:</strong> ${opts.tiers.tier0Webhook ? "Configured" : "Not set (<code>ADMIN_WEBHOOK_URL</code>)"}</li>
      <li><strong>Tier 1 Zero-DNS Email Relay / SMTP-587:</strong> ${opts.tiers.tier1Relay || opts.tiers.tier1Smtp ? "Configured" : "Not set (<code>FEDERATION_NOTIFY_RELAY_URL</code> / <code>SMTP_URL</code>)"}</li>
      <li><strong>Tier 2 Official Domain Mail:</strong> ${opts.tiers.tier2DomainMail ? "Configured" : "Not set (<code>MAIL_API_KEY</code> + <code>MAIL_FROM</code>)"}</li>
    </ul>
    ${
      opts.isAdmin
        ? `<h2>Partnership Handshakes</h2>
           <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
             <thead><tr><th>Direction</th><th>Peer</th><th>Prefix</th><th>Requested Scopes</th><th>Status</th></tr></thead>
             <tbody>${hsRows || '<tr><td colspan="5">No handshakes yet.</td></tr>'}</tbody>
           </table></div>
           <h2>Admin Inbox</h2>
           <div class="mw-table-wrap"><table class="wikitable sticky-header" style="width:100%;">
             <thead><tr><th>When</th><th>Event</th><th>Channel</th></tr></thead>
             <tbody>${nRows || '<tr><td colspan="3">Inbox is empty.</td></tr>'}</tbody>
           </table></div>`
        : `<p>Sign in as an administrator at <a href="/wiki/Special:Login">Special:Login</a> to manage subscriptions, review partnership handshakes, and view the admin inbox.</p>`
    }
  </article>`;
}
