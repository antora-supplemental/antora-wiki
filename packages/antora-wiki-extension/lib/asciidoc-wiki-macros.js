"use strict";

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeSlug(raw) {
  return String(raw || "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Factory creating an Asciidoctor extension module that registers:
 *   - inline macro `wiki:Page_Title[Optional Label]`
 *   - block macro `wiki-callout::Page_Title[title="..."]`
 *
 * Uses the live slug table fetched during `playbookBuilt`, falling back to the
 * stable `/w/redirect?slug=...` endpoint so static Antora builds never break on renames.
 */
function createWikiMacrosExtension(opts) {
  const wikiUrl = String(opts.wikiUrl || "https://wiki.antora-supplemental.org").replace(/\/$/, "");
  const slugMap = opts.slugMap || new Map();
  const missingPolicy = opts.missingTargetPolicy === "strict" ? "strict" : "loose";
  const logger = opts.logger || console;

  function resolveTarget(rawTarget) {
    const slug = normalizeSlug(rawTarget);
    const key = slug.toLowerCase();
    const hit = slugMap.get(key);
    if (hit) {
      const destSlug = hit.redirectTarget ? normalizeSlug(hit.redirectTarget) : hit.slug;
      return {
        exists: true,
        slug: destSlug,
        title: hit.title || rawTarget.replace(/_/g, " "),
        href: `${wikiUrl}/wiki/${destSlug.split("/").map(encodeURIComponent).join("/").replace(/%3A/gi, ":")}`,
      };
    }
    if (missingPolicy === "strict" && slugMap.size > 0) {
      throw new Error(`[wiki-bridge] Missing wiki target "${rawTarget}" (missingTargetPolicy: strict)`);
    }
    if (slugMap.size > 0 && logger && typeof logger.warn === "function") {
      logger.warn(`[wiki-bridge] Unresolved wiki target "${rawTarget}" — emitting stable redirect URL.`);
    }
    return {
      exists: false,
      slug,
      title: rawTarget.replace(/_/g, " "),
      href: `${wikiUrl}/w/redirect?slug=${encodeURIComponent(slug)}`,
    };
  }

  return {
    register(registry) {
      registry.inlineMacro("wiki", function () {
        this.process((parent, target, attrs) => {
          const resolved = resolveTarget(target);
          const label = attrs && attrs.$positional && attrs.$positional[0]
            ? attrs.$positional[0]
            : attrs && attrs.text
              ? attrs.text
              : resolved.title;
          const cls = resolved.exists ? "mw-wiki-xref" : "mw-wiki-xref is-pending";
          const html = `<a class="${cls}" href="${escapeHtml(resolved.href)}" target="_blank" rel="noopener"><span class="mw-wiki-badge">Wiki</span>${escapeHtml(label)}</a>`;
          return this.createInlinePass(parent, html);
        });
      });

      registry.blockMacro("wiki-callout", function () {
        this.process((parent, target, attrs) => {
          const resolved = resolveTarget(target);
          const title = (attrs && attrs.title) || `Companion Wiki: ${resolved.title}`;
          const text = (attrs && attrs.text) || "View or edit live reference notes, templates, and community caveats in the companion wiki.";
          const html = `<div class="hybrid-wiki-callout" style="margin:1rem 0;padding:0.75rem 1rem;border-radius:8px;border:1px solid color-mix(in srgb,var(--hybrid-accent,#127266) 28%,var(--hybrid-border,#d9dee7));border-left:4px solid var(--hybrid-accent,#127266);background:var(--hybrid-accent-soft,rgba(18,114,102,0.08));">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
    <div><strong>${escapeHtml(title)}</strong><div style="font-size:0.88em;opacity:0.9;margin-top:0.15rem;">${escapeHtml(text)}</div></div>
    <a class="mw-wiki-xref" href="${escapeHtml(resolved.href)}" target="_blank" rel="noopener"><span class="mw-wiki-badge">Wiki</span>Open &amp; Edit &rarr;</a>
  </div>
</div>`;
          return this.createPassBlock(parent, html);
        });
      });
    },
  };
}

module.exports = { createWikiMacrosExtension, normalizeSlug };
