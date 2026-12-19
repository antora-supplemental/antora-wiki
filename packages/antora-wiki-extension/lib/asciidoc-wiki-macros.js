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

// Shared runtime state populated by the Antora pipeline extension on `playbookBuilt`.
let sharedState = {
  wikiUrl: "https://wiki.antora-supplemental.org",
  slugMap: new Map(),
  missingTargetPolicy: "loose",
  logger: console,
};

function setSharedBridgeState(next) {
  sharedState = {
    wikiUrl: String(next.wikiUrl || sharedState.wikiUrl).replace(/\/$/, ""),
    slugMap: next.slugMap || new Map(),
    missingTargetPolicy: next.missingTargetPolicy === "strict" ? "strict" : "loose",
    logger: next.logger || console,
  };
}

function resolveTarget(rawTarget, state) {
  const s = state || sharedState;
  const slug = normalizeSlug(rawTarget);
  const key = slug.toLowerCase();
  const hit = s.slugMap.get(key);
  if (hit) {
    const destSlug = hit.redirectTarget ? normalizeSlug(hit.redirectTarget) : hit.slug;
    return {
      exists: true,
      slug: destSlug,
      title: hit.title || rawTarget.replace(/_/g, " "),
      href: `${s.wikiUrl}/wiki/${destSlug.split("/").map(encodeURIComponent).join("/").replace(/%3A/gi, ":")}`,
    };
  }
  if (s.missingTargetPolicy === "strict" && s.slugMap.size > 0) {
    throw new Error(`[wiki-bridge] Missing wiki target "${rawTarget}" (missingTargetPolicy: strict)`);
  }
  if (s.slugMap.size > 0 && s.logger && typeof s.logger.warn === "function") {
    s.logger.warn(`[wiki-bridge] Unresolved wiki target "${rawTarget}" — emitting stable redirect URL.`);
  }
  return {
    exists: false,
    slug,
    title: rawTarget.replace(/_/g, " "),
    href: `${s.wikiUrl}/w/redirect?slug=${encodeURIComponent(slug)}`,
  };
}

function registerMacros(registry, state) {
  const getState = () => state || sharedState;

  registry.inlineMacro("wiki", function () {
    this.named("wiki");
    this.positionalAttributes(["text"]);
    this.process((parent, target, attrs) => {
      const resolved = resolveTarget(target, getState());
      const label = attrs && attrs.text
        ? attrs.text
        : attrs && attrs.$positional && attrs.$positional[0]
          ? attrs.$positional[0]
          : resolved.title;
      const cls = resolved.exists ? "mw-wiki-xref" : "mw-wiki-xref is-pending";
      const html = `<a class="${cls}" href="${escapeHtml(resolved.href)}" target="_blank" rel="noopener"><span class="mw-wiki-badge">Wiki</span>${escapeHtml(label)}</a>`;
      return this.createInlinePass(parent, html);
    });
  });

  registry.blockMacro("wiki-callout", function () {
    this.named("wiki-callout");
    this.process((parent, target, attrs) => {
      const resolved = resolveTarget(target, getState());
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
}

function createWikiMacrosExtension(opts) {
  const fixedState = {
    wikiUrl: String(opts.wikiUrl || "https://wiki.antora-supplemental.org").replace(/\/$/, ""),
    slugMap: opts.slugMap || new Map(),
    missingTargetPolicy: opts.missingTargetPolicy === "strict" ? "strict" : "loose",
    logger: opts.logger || console,
  };
  return {
    register(registry) {
      registerMacros(registry, fixedState);
    },
  };
}

// Top-level Asciidoctor extension entrypoint (loaded via string path in playbook.asciidoc.extensions)
function register(registry) {
  registerMacros(registry, null);
}

module.exports = { register, createWikiMacrosExtension, setSharedBridgeState, normalizeSlug };
