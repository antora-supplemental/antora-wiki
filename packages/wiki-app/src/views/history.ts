import { computeDiff, escapeHtml, formatAuthorCredit, renderDiffTable, slugToHref } from "@antora-supplemental/wikitext-engine";
import type { PageRow, RevisionRow } from "../db/repository.js";

function fmtDelta(delta: number): string {
  if (delta > 0) return `<span class="mw-plusminus-pos">(+${delta})</span>`;
  if (delta < 0) return `<span class="mw-plusminus-neg">(${delta})</span>`;
  return `<span class="mw-plusminus-null">(0)</span>`;
}

export function renderHistoryBody(page: PageRow, revisions: RevisionRow[]): string {
  const readHref = slugToHref(page.slug);
  const rows = revisions
    .map((r, idx) => {
      const prev = revisions[idx + 1];
      const diffLink = prev
        ? `<a href="${readHref}?diff=${r.id}&amp;oldid=${prev.id}">diff</a>`
        : `<span style="color:var(--color-subtle)">diff</span>`;
      const sourceBadge =
        r.source_kind === "agent" || r.source_kind === "cli" || r.source_kind === "api"
          ? `<span class="hybrid-badge hybrid-badge-docs">${escapeHtml(r.source_kind)}</span>`
          : "";
      const harnessBadge = r.agent_harness
        ? `<span class="hybrid-badge">harness ${escapeHtml(r.agent_harness)}</span>`
        : "";
      const modelBadge = r.agent_model
        ? `<span class="hybrid-badge">agent ${escapeHtml(r.agent_model)}</span>`
        : "";
      return `<li>
        <input type="radio" name="oldid" value="${r.id}"${idx === 1 ? " checked" : ""} aria-label="Old revision ${r.id}" />
        <input type="radio" name="diff" value="${r.id}"${idx === 0 ? " checked" : ""} aria-label="New revision ${r.id}" />
        (${diffLink})
        <strong>${escapeHtml(r.created_at.slice(0, 16).replace("T", " "))} UTC</strong>
        <span>&middot; <strong>${escapeHtml(r.author_name)}</strong> ${sourceBadge} ${harnessBadge} ${modelBadge}</span>
        ${r.is_minor ? '<abbr title="Minor edit"><strong>m</strong></abbr>' : ""}
        ${fmtDelta(r.size_delta)}
        <em>${escapeHtml(r.summary || "(no summary)")}</em>
        <span style="margin-left:auto;">
          <form method="post" action="/api/v1/pages/${encodeURIComponent(page.slug)}/restore/${r.id}" style="display:inline;margin:0">
            <button type="submit" class="mw-tool-btn">Restore</button>
          </form>
        </span>
      </li>`;
    })
    .join("");

  return `<article class="mw-body">
    <div class="vector-page-titlebar">
      <h1 class="firstHeading">${escapeHtml(page.full_title)}: Revision history</h1>
      <div class="vector-page-titlebar-meta"><a class="hybrid-btn" href="${readHref}">Back to page</a></div>
    </div>
    <form method="get" action="${readHref}" style="margin-top:0.85rem;">
      <button type="submit" class="hybrid-btn hybrid-btn-primary">Compare selected revisions</button>
      <ul class="mw-history-list">${rows}</ul>
    </form>
  </article>`;
}

export function renderDiffBody(page: PageRow, oldRev: RevisionRow | null, newRev: RevisionRow): string {
  const rows = computeDiff(oldRev?.raw_content || "", newRev.raw_content);
  const readHref = slugToHref(page.slug);
  const fmtRevAuthor = (r: RevisionRow | null) =>
    r
      ? formatAuthorCredit({
          name: r.author_name,
          harness: r.agent_harness || undefined,
          model: r.agent_model || undefined,
        })
      : "None";
  return `<article class="mw-body">
    <div class="vector-page-titlebar">
      <h1 class="firstHeading">${escapeHtml(page.full_title)}: Difference between revisions</h1>
      <div class="vector-page-titlebar-meta">
        <a class="hybrid-btn" href="${readHref}?action=history">History</a>
        <a class="hybrid-btn hybrid-btn-primary" href="${readHref}">Read</a>
      </div>
    </div>
    <div class="mw-grid-cards">
      <div class="mw-card"><strong>Revision #${oldRev?.id ?? 0}</strong><br><span style="font-size:0.82rem;color:var(--color-subtle);">${escapeHtml(fmtRevAuthor(oldRev))} &middot; ${escapeHtml(oldRev?.created_at?.slice(0, 16) || "")}</span><br><em>${escapeHtml(oldRev?.summary || "")}</em></div>
      <div class="mw-card"><strong>Revision #${newRev.id}</strong><br><span style="font-size:0.82rem;color:var(--color-subtle);">${escapeHtml(fmtRevAuthor(newRev))} &middot; ${escapeHtml(newRev.created_at.slice(0, 16))}</span><br><em>${escapeHtml(newRev.summary || "")}</em></div>
    </div>
    ${renderDiffTable(rows)}
  </article>`;
}
