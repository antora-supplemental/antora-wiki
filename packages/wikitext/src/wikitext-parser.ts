import { renderCodeBlock } from "./highlighter.js";
import { normalizePageMetadata, parseAuthorCredit, parseKeywords } from "./metadata.js";
import { makeHeadingId, parseTitle, slugToHref } from "./namespaces.js";
import { decodeCommonEntities, escapeHtml, sanitizeHtml, sanitizeTemplateStyles, sanitizeUrl } from "./sanitizer.js";
import { parseWikiTable } from "./tables.js";
import { createExpandTracker, expandTemplates } from "./templates.js";
import type { PageContextMetadata, RenderContext, RenderResult, TocEntry } from "./types.js";

function extractPageMetaTag(src: string): { source: string; metadata: PageContextMetadata } {
  const meta: PageContextMetadata = {};
  const re = /\{\{\s*Page_meta\s*\|([\s\S]*?)\}\}/gi;
  const cleaned = src.replace(re, (_m, body: string) => {
    const parts = body.split("|");
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const key = part.slice(0, eq).trim().toLowerCase().replace(/-/g, "_");
      const val = part.slice(eq + 1).trim();
      if (!val) continue;
      switch (key) {
        case "description":
          meta.description = val;
          break;
        case "audience":
          meta.audience = val;
          break;
        case "usage_context":
          meta.usageContext = val;
          break;
        case "status":
          meta.status = val;
          break;
        case "diataxis":
          meta.diataxis = val;
          break;
        case "doc_type":
          meta.docType = val;
          break;
        case "keywords":
        case "tags":
          meta.keywords = parseKeywords(val);
          break;
        case "orig_author": {
          const c = parseAuthorCredit(val);
          if (c) meta.origAuthor = c;
          break;
        }
        case "last_author": {
          const c = parseAuthorCredit(val);
          if (c) meta.lastAuthor = c;
          break;
        }
        case "created":
        case "orig_created_at":
          meta.origCreatedAt = val;
          break;
        case "last_edited":
          meta.lastEditedAt = val;
          break;
        case "canonical_docs_url":
          meta.canonicalDocsUrl = val;
          break;
        default:
          break;
      }
    }
    return "";
  });
  return { source: cleaned, metadata: normalizePageMetadata(meta) };
}

export function parseWikitext(rawSource: string, ctx: RenderContext): RenderResult {
  const { source, metadata } = extractPageMetaTag((rawSource || "").replace(/\r\n/g, "\n"));
  const linksSet = new Set<string>();
  const categoriesSet = new Set<string>();
  const styles: string[] = [];
  const refs: Array<{ id: number; name?: string; text: string }> = [];
  const refByName = new Map<string, number>();

  // Redirect detection
  const redirectMatch = source.match(/^\s*#REDIRECT\s*\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/i);
  if (redirectMatch) {
    const target = parseTitle(redirectMatch[1]);
    linksSet.add(target.slug);
    return {
      html: `<div class="mw-message-box ambox-notice"><p>Redirect to <a href="${slugToHref(target.slug)}">${escapeHtml(target.fullTitle)}</a></p></div>`,
      plainText: `Redirect to ${target.fullTitle}`,
      toc: [],
      links: Array.from(linksSet),
      categories: [],
      templates: [],
      antoraRefs: [],
      redirectTarget: target.fullTitle,
      styles: [],
      noToc: true,
      noEditSection: true,
      sections: [],
    };
  }

  // Replace signatures on parse (when viewing/saving)
  const withSigs = ctx.signatureUser
    ? source.replace(/~~~~~/g, new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC")
        .replace(/~~~~/g, `—[[User:${ctx.signatureUser}|${ctx.signatureUser}]] (${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC)`)
        .replace(/~~~/g, `[[User:${ctx.signatureUser}|${ctx.signatureUser}]]`)
    : source;

  const tracker = createExpandTracker();
  let expanded = expandTemplates(withSigs, ctx, tracker, 0);

  // Extract TemplateStyles
  expanded = expanded.replace(/<templatestyles[^>]*>([\s\S]*?)<\/templatestyles>/gi, (_m, css: string) => {
    styles.push(sanitizeTemplateStyles(css));
    return "";
  });

  // Behavior switches
  const noToc = /__NOTOC__/i.test(expanded);
  const forceToc = /__FORCETOC__/i.test(expanded);
  const noEditSection = /__NOEDITSECTION__/i.test(expanded);
  const explicitToc = /__TOC__/i.test(expanded);
  expanded = expanded.replace(/__(?:NOTOC|FORCETOC|NOEDITSECTION)__/gi, "");

  // Mask raw blocks (<nowiki>, <pre>, <syntaxhighlight>, <source>, <math>, <gallery>)
  const rawBlocks: string[] = [];
  const stashRaw = (html: string) => {
    const token = `\u0000RAW${rawBlocks.length}\u0000`;
    rawBlocks.push(html);
    return token;
  };

  expanded = expanded.replace(/<!--[\s\S]*?-->/g, "");
  expanded = expanded.replace(/<nowiki>([\s\S]*?)<\/nowiki>/gi, (_m, body: string) => stashRaw(escapeHtml(body)));
  expanded = expanded.replace(/<(syntaxhighlight|source)(?:\s+[^>]*)?lang=["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, lang: string, body: string) =>
    stashRaw(renderCodeBlock(body.replace(/^\n/, ""), lang))
  );
  expanded = expanded.replace(/<(syntaxhighlight|source)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, body: string) =>
    stashRaw(renderCodeBlock(body.replace(/^\n/, ""), ""))
  );
  expanded = expanded.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_m, body: string) => stashRaw(`<pre>${escapeHtml(body.replace(/^\n/, ""))}</pre>`));
  expanded = expanded.replace(/<math[^>]*>([\s\S]*?)<\/math>/gi, (_m, expr: string) =>
    stashRaw(`<span class="mwe-math-element" title="${escapeHtml(expr.trim())}"><code>${escapeHtml(expr.trim())}</code></span>`)
  );
  expanded = expanded.replace(/<gallery[^>]*>([\s\S]*?)<\/gallery>/gi, (_m, body: string) => {
    const items = body
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [rawFile, cap] = line.split("|");
        const name = rawFile.replace(/^(?:File|Image):/i, "").trim();
        const url = ctx.fileUrl ? ctx.fileUrl(name) : `/files/${encodeURIComponent(name)}`;
        return `<li class="mw-gallery-item"><img src="${escapeHtml(url)}" alt="${escapeHtml(cap || name)}" loading="lazy" /><div>${escapeHtml(cap || name)}</div></li>`;
      })
      .join("");
    return stashRaw(`<ul class="mw-gallery">${items}</ul>`);
  });

  // Extract <ref> footnotes
  expanded = expanded.replace(/<ref(?:\s+name=["']?([^"'\s/>]+)["']?)?\s*(?:\/>|>([\s\S]*?)<\/ref>)/gi, (_m, name: string | undefined, content: string | undefined) => {
    if (name && !content && refByName.has(name)) {
      const id = refByName.get(name)!;
      return `<sup id="cite_ref-${id}" class="reference"><a href="#cite_note-${id}">[${id}]</a></sup>`;
    }
    const id = refs.length + 1;
    if (name) refByName.set(name, id);
    refs.push({ id, name, text: (content || "").trim() });
    return `<sup id="cite_ref-${id}" class="reference"><a href="#cite_note-${id}">[${id}]</a></sup>`;
  });

  const renderInline = (text: string): string => {
    let s = text;

    // Protect HTML tags we already trust; sanitize raw user HTML inline after
    // First transform internal [[links]]
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]([a-zA-Z]*)/g, (_m, rawTarget: string, label: string | undefined, trail: string) => {
      const targetTrim = rawTarget.trim();
      // Antora doc cross-link: [[docs:coord|label]] or [[antora:coord|label]]
      if (/^(?:docs|antora):/i.test(targetTrim)) {
        const coord = targetTrim.replace(/^(?:docs|antora):/i, "").trim();
        tracker.antoraRefs.push({ coord, kind: "link" });
        const resolved = ctx.resolveAntoraDoc ? ctx.resolveAntoraDoc(coord) : null;
        const href = resolved ? resolved.url : `${ctx.docsBaseUrl || "https://docs.antora-supplemental.org"}/`;
        const display = label !== undefined ? label : (resolved?.title || coord);
        const cls = resolved?.missing ? "mw-antora-link is-missing" : "mw-antora-link";
        return `<a class="${cls}" href="${escapeHtml(sanitizeUrl(href))}" target="_blank" rel="noopener"><span class="mw-antora-badge">Docs</span>${escapeHtml(display)}${escapeHtml(trail)}</a>`;
      }

      // Category link (hidden unless escaped with leading colon [[Category:...]])
      if (/^Category:/i.test(targetTrim)) {
        const cat = targetTrim.replace(/^Category:/i, "").trim().replace(/_/g, " ");
        if (cat) categoriesSet.add(cat);
        return "";
      }

      // File / Image embed
      if (/^(?:File|Image):/i.test(targetTrim)) {
        const fname = targetTrim.replace(/^(?:File|Image):/i, "").trim();
        const url = ctx.fileUrl ? ctx.fileUrl(fname) : `/files/${encodeURIComponent(fname)}`;
        const parts = (label || "").split("|").map((p) => p.trim()).filter(Boolean);
        const alt = parts.filter((p) => !/^(?:thumb|thumbnail|frame|left|right|center|\d+px)$/i.test(p)).join(" ") || fname;
        const widthPart = parts.find((p) => /^\d+px$/i.test(p));
        const widthAttr = widthPart ? ` width="${parseInt(widthPart, 10)}"` : "";
        return `<figure class="mw-image-figure"><img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}"${widthAttr} loading="lazy" /><figcaption>${escapeHtml(alt)}</figcaption></figure>`;
      }

      const isEscapedCat = /^:Category:/i.test(targetTrim);
      const parsed = parseTitle(targetTrim);
      linksSet.add(parsed.slug);

      const display =
        label !== undefined
          ? label === ""
            ? parsed.title.replace(/\s*\([^)]+\)\s*$/, "")
            : decodeCommonEntities(label)
          : isEscapedCat
            ? `Category:${parsed.title}`
            : parsed.fullTitle;

      const currentParsed = parseTitle(ctx.title);
      if (parsed.slug === currentParsed.slug && !parsed.fragment) {
        return `<a class="mw-selflink">${escapeHtml(display + trail)}</a>`;
      }
      const isVirtual = parsed.namespace === -1 || parsed.namespace === 14;
      const exists = isVirtual || (ctx.pageExists ? ctx.pageExists(parsed.slug) : true);
      const cls = exists ? "" : ' class="new" title="' + escapeHtml(parsed.fullTitle) + ' (page does not exist)"';
      return `<a href="${slugToHref(targetTrim)}"${cls}>${escapeHtml(display + trail)}</a>`;
    });

    // External bracketed links [https://... Label]
    s = s.replace(/\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]/g, (_m, url: string, label: string | undefined) => {
      const safe = sanitizeUrl(url);
      if (!safe) return "";
      return `<a class="external" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(decodeCommonEntities(label || safe))}</a>`;
    });

    // Bold / Italic wiki quotes
    s = s.replace(/'''''([^'\n]+)'''''/g, "<strong><em>$1</em></strong>");
    s = s.replace(/'''([^'\n]+)'''/g, "<strong>$1</strong>");
    s = s.replace(/''([^'\n]+)''/g, "<em>$1</em>");

    // Inline code backticks (nice hybrid ergonomics alongside <code>)
    s = s.replace(/`([^`\n]+)`/g, (_m, c: string) => `<code>${escapeHtml(c)}</code>`);

    return sanitizeHtml(s);
  };

  // Block-level parse
  const lines = expanded.split("\n");
  const blocks: string[] = [];
  const toc: TocEntry[] = [];
  const sections: Array<{ index: number; level: number; heading: string; id: string }> = [];
  const headingSeen = new Map<string, number>();
  const levelCounters = [0, 0, 0, 0, 0, 0];
  let sectionIdx = 0;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === "__TOC__") {
      blocks.push("\u0000TOC\u0000");
      i++;
      continue;
    }

    // Standalone Antora fragment placeholder
    if (/^\u0000ANTORA\d+\u0000$/.test(trimmed)) {
      blocks.push(trimmed);
      i++;
      continue;
    }

    // Standalone raw block placeholder
    if (/^\u0000RAW\d+\u0000$/.test(trimmed)) {
      blocks.push(trimmed);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^-{4,}$/.test(trimmed)) {
      blocks.push("<hr />");
      i++;
      continue;
    }

    // MediaWiki Heading (== Heading ==)
    const hMatch = trimmed.match(/^(={1,6})\s*(.+?)\s*\1\s*$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const headingText = decodeCommonEntities(hMatch[2].replace(/'''?/g, "").trim());
      const id = makeHeadingId(headingText, headingSeen);
      sectionIdx++;
      levelCounters[level - 1]++;
      for (let k = level; k < levelCounters.length; k++) levelCounters[k] = 0;
      const numParts = levelCounters.slice(1, level).filter((n) => n > 0);
      const number = numParts.join(".") || String(levelCounters[0]);
      if (level >= 2 && level <= 4) {
        toc.push({ id, text: headingText, level: level - 1, number, sectionIndex: sectionIdx });
      }
      sections.push({ index: sectionIdx, level, heading: headingText, id });
      const editHtml = noEditSection
        ? ""
        : `<span class="mw-editsection"><span class="mw-editsection-bracket">[</span><a href="${slugToHref(ctx.title)}?action=edit&amp;section=${sectionIdx}">edit</a><span class="mw-editsection-bracket">]</span></span>`;
      blocks.push(`<div class="mw-heading mw-heading${level}"><h${level} id="${escapeHtml(id)}">${renderInline(hMatch[2])}</h${level}>${editHtml}</div>`);
      i++;
      continue;
    }

    // MediaWiki pipe table
    if (trimmed.startsWith("{|")) {
      const tbl = parseWikiTable(lines, i, { renderInline, stickyTablesDefault: ctx.stickyTablesDefault });
      blocks.push(tbl.html);
      i = tbl.nextIdx;
      continue;
    }

    // Unordered / Ordered / Definition lists
    if (/^[*#;:]/.test(trimmed)) {
      const listLines: string[] = [];
      while (i < lines.length && /^[*#;:]/.test(lines[i].trim())) {
        listLines.push(lines[i].trim());
        i++;
      }
      blocks.push(renderWikiLists(listLines, renderInline));
      continue;
    }

    // Indented preformatted line (MediaWiki leading space)
    if (line.startsWith(" ") && !trimmed.startsWith("<")) {
      const preLines: string[] = [];
      while (i < lines.length && lines[i].startsWith(" ") && lines[i].trim().length > 0) {
        preLines.push(lines[i].slice(1));
        i++;
      }
      blocks.push(`<pre>${escapeHtml(preLines.join("\n"))}</pre>`);
      continue;
    }

    // Raw HTML block element pass-through (sanitized) — skip open collapsible wrapper so inner wikitext parses
    if (/^<div class="mw-collapsible">/i.test(trimmed)) {
      blocks.push(trimmed);
      i++;
      continue;
    }
    if (/^<\/div><\/div>$/i.test(trimmed)) {
      blocks.push(trimmed);
      i++;
      continue;
    }
    if (/^<(?:div|table|section|details|blockquote|figure|ul|ol|dl|h[1-6]|hr|pre)\b/i.test(trimmed)) {
      const htmlLines: string[] = [line];
      i++;
      while (i < lines.length && lines[i].trim() !== "" && !lines[i].trim().startsWith("==") && !lines[i].trim().startsWith("{|")) {
        htmlLines.push(lines[i]);
        i++;
      }
      const joined = htmlLines
        .join("\n")
        .replace(/\[\[[^\]]+\]\]/g, (m) => renderInline(m))
        .replace(/\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]/g, (m) => renderInline(m))
        .replace(/<references\s*\/?>/gi, "\u0000REFLIST\u0000");
      blocks.push(sanitizeHtml(joined));
      continue;
    }

    // Regular paragraph
    const pLines: string[] = [];
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t || /^={1,6}\s*.+\s*={1,6}$/.test(t) || t.startsWith("{|") || /^[*#;:]/.test(t) || /^-{4,}$/.test(t) || /^\u0000(?:RAW|ANTORA)\d+\u0000$/.test(t) || t === "__TOC__" || /^<(?:div|table|details|blockquote|figure)\b/i.test(t)) {
        break;
      }
      pLines.push(lines[i]);
      i++;
    }
    const pHtml = renderInline(pLines.join(" "));
    if (pHtml.trim()) blocks.push(`<p>${pHtml}</p>`);
  }

  let html = blocks.join("\n");

  // Render <references />
  const renderRefsList = () => {
    if (!refs.length) return "";
    const items = refs
      .map((r) => `<li id="cite_note-${r.id}"><a href="#cite_ref-${r.id}">^</a> ${renderInline(r.text)}</li>`)
      .join("");
    return `<ol class="references">${items}</ol>`;
  };
  if (html.includes("\u0000REFLIST\u0000")) {
    html = html.replace(/\u0000REFLIST\u0000/g, renderRefsList());
  } else if (/<references\s*\/?>/i.test(html)) {
    html = html.replace(/<references\s*\/?>/gi, renderRefsList());
  } else if (refs.length > 0) {
    html += `\n<div class="mw-heading mw-heading2"><h2 id="References">References</h2></div>\n${renderRefsList()}`;
  }

  // Inline TOC if explicitly requested or >= 4 headings and not suppressed
  const tocHtml =
    !noToc && (explicitToc || forceToc || toc.length >= 4)
      ? `<div class="toc" role="navigation" aria-label="Contents"><div class="toctitle">Contents</div><ul>${toc
          .map((t) => `<li class="toclevel-${t.level}"><a href="#${escapeHtml(t.id)}"><span class="tocnumber">${escapeHtml(t.number)}</span> ${escapeHtml(t.text)}</a></li>`)
          .join("")}</ul></div>`
      : "";
  if (html.includes("\u0000TOC\u0000")) {
    html = html.replace("\u0000TOC\u0000", tocHtml);
  } else if (tocHtml) {
    const firstHeading = html.search(/<div class="mw-heading mw-heading[1-6]">/);
    if (firstHeading >= 0) {
      html = html.slice(0, firstHeading) + tocHtml + "\n" + html.slice(firstHeading);
    } else {
      html = tocHtml + "\n" + html;
    }
  }

  // Restore raw blocks and Antora transclusion fragments
  html = html.replace(/\u0000RAW(\d+)\u0000/g, (_m, n) => rawBlocks[Number(n)] ?? "");
  for (const [ph, frag] of tracker.antoraPlaceholders.entries()) {
    html = html.split(ph).join(frag);
  }

  const plainText = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    html,
    plainText,
    toc: noToc ? [] : toc,
    links: Array.from(linksSet),
    categories: Array.from(categoriesSet),
    templates: Array.from(tracker.templates),
    antoraRefs: tracker.antoraRefs,
    redirectTarget: null,
    styles,
    noToc,
    noEditSection,
    sections,
    metadata,
  };
}

function renderWikiLists(lines: string[], renderInline: (t: string) => string): string {
  const out: string[] = [];
  let prev = "";
  const closeTo = (commonLen: number) => {
    for (let k = prev.length - 1; k >= commonLen; k--) {
      const ch = prev[k];
      if (ch === "*") out.push("</li></ul>");
      else if (ch === "#") out.push("</li></ol>");
      else if (ch === ";") out.push("</dt></dl>");
      else if (ch === ":") out.push("</dd></dl>");
    }
  };
  for (const line of lines) {
    const m = line.match(/^([*#;:]+)\s*(.*)$/);
    if (!m) continue;
    const prefix = m[1];
    const body = renderInline(m[2]);
    let common = 0;
    while (common < prev.length && common < prefix.length && prev[common] === prefix[common]) common++;
    closeTo(common);
    if (common === prefix.length && common > 0) {
      const last = prefix[prefix.length - 1];
      if (last === "*" || last === "#") out.push(`</li><li>${body}`);
      else if (last === ";") out.push(`</dt><dt>${body}`);
      else out.push(`</dd><dd>${body}`);
    } else {
      for (let k = common; k < prefix.length; k++) {
        const ch = prefix[k];
        if (ch === "*") out.push(`<ul><li>${k === prefix.length - 1 ? body : ""}`);
        else if (ch === "#") out.push(`<ol><li>${k === prefix.length - 1 ? body : ""}`);
        else if (ch === ";") out.push(`<dl><dt>${k === prefix.length - 1 ? body : ""}`);
        else out.push(`<dl><dd>${k === prefix.length - 1 ? body : ""}`);
      }
    }
    prev = prefix;
  }
  closeTo(0);
  return out.join("");
}

export function extractSection(source: string, sectionIndex: number): string {
  if (sectionIndex <= 0) return source;
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let current = 0;
  let start = -1;
  let targetLevel = 7;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].trim().match(/^(={1,6})\s*(.+?)\s*\1\s*$/);
    if (m) {
      current++;
      if (current === sectionIndex) {
        start = i;
        targetLevel = m[1].length;
        continue;
      }
      if (start >= 0 && m[1].length <= targetLevel) {
        return lines.slice(start, i).join("\n");
      }
    }
  }
  return start >= 0 ? lines.slice(start).join("\n") : "";
}

export function replaceSection(source: string, sectionIndex: number, replacement: string): string {
  if (sectionIndex <= 0) return replacement;
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let current = 0;
  let start = -1;
  let end = lines.length;
  let targetLevel = 7;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].trim().match(/^(={1,6})\s*(.+?)\s*\1\s*$/);
    if (m) {
      current++;
      if (current === sectionIndex) {
        start = i;
        targetLevel = m[1].length;
        continue;
      }
      if (start >= 0 && m[1].length <= targetLevel) {
        end = i;
        break;
      }
    }
  }
  if (start < 0) return source;
  const before = lines.slice(0, start);
  const after = lines.slice(end);
  return [...before, replacement.replace(/\r\n/g, "\n").replace(/\n$/, ""), ...after].join("\n");
}
