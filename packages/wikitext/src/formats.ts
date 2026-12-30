import { renderCentrMark } from "./centrmark.js";
import { renderCodeBlock } from "./highlighter.js";
import { normalizePageMetadata, parseAuthorCredit, parseKeywords } from "./metadata.js";
import { makeHeadingId, parseTitle, slugToHref } from "./namespaces.js";
import { escapeHtml, sanitizeHtml, sanitizeUrl } from "./sanitizer.js";
import type { ContentModel, PageContextMetadata, RenderContext, RenderResult, TocEntry } from "./types.js";
import { parseWikitext } from "./wikitext-parser.js";

export function renderContent(source: string, contentModel: ContentModel, ctx: RenderContext): RenderResult {
  switch (contentModel) {
    case "wikitext":
      return parseWikitext(source, ctx);
    case "markdown":
      return renderMarkdown(source, ctx);
    case "asciidoc":
      return renderAsciiDoc(source, ctx);
    case "centrmark":
      return renderCentrMark(source, ctx);
    case "json":
      return renderJson(source);
    case "css":
      return renderCodeDocument(source, "css");
    case "javascript":
      return renderCodeDocument(source, "javascript");
    case "plain":
    default:
      return renderCodeDocument(source, "plain");
  }
}

function renderCodeDocument(source: string, lang: string): RenderResult {
  return {
    html: renderCodeBlock(source, lang),
    plainText: source,
    toc: [],
    links: [],
    categories: [],
    templates: [],
    antoraRefs: [],
    redirectTarget: null,
    styles: [],
    noToc: true,
    noEditSection: true,
    sections: [],
  };
}

function renderJson(source: string): RenderResult {
  let formatted = source;
  let extra = "";
  try {
    const parsed = JSON.parse(source);
    formatted = JSON.stringify(parsed, null, 2);
    if (parsed && typeof parsed === "object" && parsed.params && typeof parsed.params === "object") {
      const rows = Object.entries(parsed.params as Record<string, Record<string, unknown>>)
        .map(
          ([k, v]) =>
            `<tr><td><code>${escapeHtml(k)}</code></td><td>${escapeHtml(String(v.label ?? k))}</td><td>${escapeHtml(String(v.description ?? ""))}</td><td>${escapeHtml(String(v.type ?? "string"))}</td><td>${v.required ? "Yes" : "No"}</td></tr>`
        )
        .join("");
      extra = `<div class="mw-heading mw-heading2"><h2 id="TemplateData">TemplateData Parameters</h2></div><table class="wikitable sticky-header"><thead><tr><th scope="col">Parameter</th><th scope="col">Label</th><th scope="col">Description</th><th scope="col">Type</th><th scope="col">Required</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
  } catch {
    extra = `<div class="mw-message-box mw-message-box-error"><p>Invalid JSON syntax.</p></div>`;
  }
  return {
    html: `${extra}${renderCodeBlock(formatted, "json")}`,
    plainText: source,
    toc: [],
    links: [],
    categories: [],
    templates: [],
    antoraRefs: [],
    redirectTarget: null,
    styles: [],
    noToc: true,
    noEditSection: true,
    sections: [],
  };
}

function parseSimpleYamlFrontmatter(block: string): { metadata: PageContextMetadata; categories: string[] } {
  const meta: PageContextMetadata = {};
  const categories = new Set<string>();
  const lines = block.replace(/\r\n/g, "\n").split("\n");
  const unquote = (v: string) => {
    const t = v.trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      return t.slice(1, -1).replace(/\\(["'\\])/g, "$1").trim();
    }
    return t;
  };
  const parseListVal = (raw: string): string[] => {
    const t = raw.trim();
    if (t.startsWith("[") && t.endsWith("]")) {
      return t.slice(1, -1).split(",").map(unquote).filter(Boolean);
    }
    return t.split(",").map(unquote).filter(Boolean);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    let val = m[2].trim();
    let listItems: string[] | null = null;
    if (!val) {
      listItems = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) {
        i++;
        listItems.push(unquote(lines[i].replace(/^\s*-\s+/, "")));
      }
      if (!listItems.length) listItems = null;
    }
    const cleanVal = unquote(val);

    switch (key) {
      case "description":
        meta.description = cleanVal;
        break;
      case "audience":
      case "page-audience":
        meta.audience = cleanVal;
        break;
      case "usage_context":
      case "usagecontext":
      case "page-usage-context":
        meta.usageContext = cleanVal;
        break;
      case "status":
      case "page-status":
        meta.status = cleanVal;
        break;
      case "diataxis":
      case "page-diataxis":
        meta.diataxis = cleanVal;
        break;
      case "doc_type":
      case "doctype":
      case "page-doc-type":
        meta.docType = cleanVal;
        break;
      case "keywords":
      case "tags":
      case "page-keywords":
        meta.keywords = parseKeywords([...(meta.keywords || []), ...(listItems ?? parseListVal(val))]);
        break;
      case "categories":
      case "category":
      case "page-categories":
        for (const c of listItems ?? parseListVal(val)) categories.add(c);
        break;
      case "orig_author":
      case "origauthor":
      case "page-orig-author":
      case "author": {
        const credit = parseAuthorCredit(cleanVal);
        if (credit) meta.origAuthor = credit;
        break;
      }
      case "last_author":
      case "lastauthor":
      case "page-last-author": {
        const credit = parseAuthorCredit(cleanVal);
        if (credit) meta.lastAuthor = credit;
        break;
      }
      case "created":
      case "orig_created_at":
      case "page-created":
        meta.origCreatedAt = cleanVal;
        break;
      case "last_edited":
      case "page-last-edited":
        meta.lastEditedAt = cleanVal;
        break;
      case "canonical_docs_url":
      case "canonicaldocsurl":
      case "page-canonical-docs-url":
        meta.canonicalDocsUrl = cleanVal;
        break;
      default:
        break;
    }
  }
  return { metadata: normalizePageMetadata(meta), categories: Array.from(categories) };
}

function renderMarkdown(raw: string, ctx: RenderContext): RenderResult {
  let source = (raw || "").replace(/\r\n/g, "\n");
  let metadata: PageContextMetadata = {};
  const categories = new Set<string>();
  const fmMatch = source.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (fmMatch) {
    const fm = parseSimpleYamlFrontmatter(fmMatch[1]);
    metadata = fm.metadata;
    for (const c of fm.categories) categories.add(c);
    source = source.slice(fmMatch[0].length);
  }
  const lines = source.split("\n");
  const blocks: string[] = [];
  const toc: TocEntry[] = [];
  const sections: Array<{ index: number; level: number; heading: string; id: string }> = [];
  const links = new Set<string>();
  const antoraRefs: Array<{ coord: string; kind: "link" | "fragment"; section?: string }> = [];
  const seen = new Map<string, number>();

  const inline = (t: string) => {
    let s = escapeHtml(t);
    // Code spans
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Wikilinks [[...]]
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, rawTarget: string, label: string | undefined) => {
      const target = rawTarget.trim();
      if (/^(?:docs|antora):/i.test(target)) {
        const coord = target.replace(/^(?:docs|antora):/i, "").trim();
        antoraRefs.push({ coord, kind: "link" });
        const r = ctx.resolveAntoraDoc ? ctx.resolveAntoraDoc(coord) : null;
        return `<a class="mw-antora-link" href="${escapeHtml(r?.url || ctx.docsBaseUrl || "#")}" target="_blank" rel="noopener"><span class="mw-antora-badge">Docs</span>${escapeHtml(label || r?.title || coord)}</a>`;
      }
      if (/^Category:/i.test(target)) {
        categories.add(target.replace(/^Category:/i, "").trim());
        return "";
      }
      const p = parseTitle(target);
      links.add(p.slug);
      const exists = ctx.pageExists ? ctx.pageExists(p.slug) : true;
      return `<a href="${slugToHref(target)}"${exists ? "" : ' class="new"'}>${escapeHtml(label || p.fullTitle)}</a>`;
    });
    // Markdown links
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, url: string) => {
      const safe = sanitizeUrl(url);
      return safe ? `<a class="${safe.startsWith("http") ? "external" : ""}" href="${escapeHtml(safe)}">${text}</a>` : text;
    });
    // Emphasis
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    return sanitizeHtml(s);
  };

  let i = 0;
  let secIdx = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }

    // Fenced code
    const fence = trimmed.match(/^```(\w*)/);
    if (fence) {
      const lang = fence[1];
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(renderCodeBlock(codeLines.join("\n"), lang));
      continue;
    }

    // Callout / blockquote
    if (trimmed.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      const first = qLines[0]?.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]/i);
      if (first) {
        const kind = first[1].toLowerCase();
        const cls = kind === "warning" || kind === "caution" ? "mw-message-box-warning" : kind === "important" ? "mw-message-box-error" : kind === "tip" ? "mw-message-box-success" : "ambox-notice";
        blocks.push(`<div class="mw-message-box ${cls}"><div class="ambox-title">${first[1].toUpperCase()}</div><p>${inline(qLines.slice(1).join(" "))}</p></div>`);
      } else {
        blocks.push(`<blockquote><p>${inline(qLines.join(" "))}</p></blockquote>`);
      }
      continue;
    }

    // Headings
    const hm = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (hm) {
      const lvl = hm[1].length;
      const text = hm[2].trim();
      const id = makeHeadingId(text, seen);
      secIdx++;
      if (lvl >= 2 && lvl <= 4) toc.push({ id, text, level: lvl - 1, number: String(secIdx), sectionIndex: secIdx });
      sections.push({ index: secIdx, level: lvl, heading: text, id });
      blocks.push(`<div class="mw-heading mw-heading${lvl}"><h${lvl} id="${escapeHtml(id)}">${inline(text)}</h${lvl}></div>`);
      i++;
      continue;
    }

    // GFM pipe table
    if (trimmed.includes("|") && lines[i + 1] && /^\|?[\s:|-]+\|/.test(lines[i + 1].trim())) {
      const headerCells = trimmed.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        bodyRows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        i++;
      }
      const sticky = ctx.stickyTablesDefault !== false ? ' sticky-header' : "";
      blocks.push(
        `<table class="wikitable${sticky}" data-sticky-header="true"><thead><tr>${headerCells.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
      );
      continue;
    }

    // Lists
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const tag = ordered ? "ol" : "ul";
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\d+\.\s+/.test(lines[i].trim()) : /^[-*+]\s+/.test(lines[i].trim()))) {
        const body = lines[i].trim().replace(/^(?:[-*+]|\d+\.)\s+/, "");
        const check = body.match(/^\[([ xX])\]\s+(.*)$/);
        if (check) {
          items.push(`<li><input type="checkbox" disabled${check[1].toLowerCase() === "x" ? " checked" : ""} /> ${inline(check[2])}</li>`);
        } else {
          items.push(`<li>${inline(body)}</li>`);
        }
        i++;
      }
      blocks.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }

    if (/^---+$/.test(trimmed)) { blocks.push("<hr />"); i++; continue; }

    // Paragraph
    const pLines: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|[-*+]\s|\d+\.\s|---)/.test(lines[i].trim())) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push(`<p>${inline(pLines.join(" "))}</p>`);
  }

  const html = blocks.join("\n");
  return {
    html,
    plainText: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    toc,
    links: Array.from(links),
    categories: Array.from(categories),
    templates: [],
    antoraRefs,
    redirectTarget: null,
    styles: [],
    noToc: false,
    noEditSection: true,
    sections,
    metadata,
  };
}

function renderAsciiDoc(raw: string, ctx: RenderContext): RenderResult {
  const source = (raw || "").replace(/\r\n/g, "\n");
  const lines = source.split("\n");
  const attrs = new Map<string, string>();
  const categories = new Set<string>();
  const blocks: string[] = [];
  const toc: TocEntry[] = [];
  const sections: Array<{ index: number; level: number; heading: string; id: string }> = [];
  const links = new Set<string>();
  const antoraRefs: Array<{ coord: string; kind: "link" | "fragment"; section?: string }> = [];
  const seen = new Map<string, number>();

  const resolveXrefHref = (coord: string): { url: string; title: string } => {
    const r = ctx.resolveAntoraDoc ? ctx.resolveAntoraDoc(coord) : null;
    if (r && !r.missing) return r;
    const base = (ctx.docsBaseUrl || "https://docs.antora-supplemental.org").replace(/\/$/, "");
    // Construct clean best-effort URL for Antora GK / hub xrefs
    const clean = coord.replace(/\.adoc(?=#|$)/, "").replace(/^general-knowledge::/, "general-knowledge/").replace(/^home::/, "home/");
    const [pathPart, hash] = clean.split("#");
    const isGk = /^(?:explanation|how-to|reference|tutorials)\//.test(pathPart);
    const fullPath = base.includes("docs.devcentr.org") && isGk ? `general-knowledge/${pathPart}` : pathPart;
    const url = `${base}/${fullPath.replace(/^\/+|\/+$/g, "")}/${hash ? `#${hash}` : ""}`;
    return { url, title: pathPart.split("/").pop()?.replace(/-/g, " ") || coord };
  };

  const inline = (t: string) => {
    let s = t.replace(/\{([a-zA-Z0-9_-]+)\}/g, (m, k) => attrs.get(k) ?? m);
    s = escapeHtml(s);
    // Protect inline code spans before macro expansion
    const codeSpans: string[] = [];
    s = s.replace(/`([^`]+)`/g, (_m, c: string) => {
      const idx = codeSpans.length;
      codeSpans.push(`<code>${c}</code>`);
      return `\u0000CS${idx}\u0000`;
    });
    // Protect generated anchor tags so bold/italic regexes don't mangle URLs containing underscores
    const anchorSpans: string[] = [];
    const stashAnchor = (html: string) => {
      const idx = anchorSpans.length;
      anchorSpans.push(html);
      return `\u0000AN${idx}\u0000`;
    };
    // xref:coord[label]
    s = s.replace(/xref:([^\s\[]+)\[([^\]]*)\]/g, (_m, coord: string, label: string) => {
      antoraRefs.push({ coord, kind: "link" });
      const r = resolveXrefHref(coord);
      const cleanLabel = (label || r.title).replace(/\^$/, "");
      return stashAnchor(
        `<a class="mw-antora-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener"><span class="mw-antora-badge">Docs</span>${cleanLabel}</a>`
      );
    });
    // wiki:Page[label]
    s = s.replace(/wiki:([^\s\[]+)\[([^\]]*)\]/g, (_m, target: string, label: string) => {
      const p = parseTitle(target);
      links.add(p.slug);
      return stashAnchor(`<a href="${slugToHref(target)}">${(label || p.fullTitle).replace(/\^$/, "")}</a>`);
    });
    // link:https://url[label] or bare https://url[label]
    s = s.replace(/(?:link:)?(https?:\/\/[^\s\[]+)\[([^\]]*)\]/g, (_m, url: string, label: string) => {
      const safe = sanitizeUrl(url);
      const cleanLabel = (label || safe).replace(/\^$/, "");
      return safe
        ? stashAnchor(`<a class="external" href="${escapeHtml(safe)}" target="_blank" rel="noopener">${cleanLabel}</a>`)
        : cleanLabel;
    });
    // link:relative[label]
    s = s.replace(/link:([^\s\[]+)\[([^\]]*)\]/g, (_m, url: string, label: string) => {
      const cleanLabel = (label || url).replace(/\^$/, "");
      return stashAnchor(`<span>${cleanLabel}</span>`);
    });
    // Bold **...** and *...*
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
    // Italic _..._ (word-bounded so snake_case stays intact)
    s = s.replace(/(^|[\s(\[])_([^_\n]+)_(?=$|[\s.,;:!?)\]])/g, "$1<em>$2</em>");
    // Restore anchors and code spans
    s = s.replace(/\u0000AN(\d+)\u0000/g, (_m, idx) => anchorSpans[Number(idx)] ?? "");
    s = s.replace(/\u0000CS(\d+)\u0000/g, (_m, idx) => codeSpans[Number(idx)] ?? "");
    return sanitizeHtml(s);
  };

  let i = 0;
  let secIdx = 0;
  let pendingLang = "";
  let pendingCols = 0;
  let pendingHasHeader = false;
  let pendingCaption = "";
  let pendingAnchor = "";

  const resetPendingTable = () => {
    pendingCols = 0;
    pendingHasHeader = false;
    pendingCaption = "";
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }

    // Skip horizontal rules
    if (trimmed === "---" || trimmed === "'''") {
      blocks.push("<hr />");
      i++;
      continue;
    }

    // Comments
    if (trimmed.startsWith("//")) { i++; continue; }

    // Attribute definitions :key: val
    const am = trimmed.match(/^:([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (am) {
      attrs.set(am[1], am[2]);
      i++;
      continue;
    }

    // Anchors [[id]] or [#id]
    const anchorM = trimmed.match(/^(?:\[\[([a-zA-Z0-9_.:-]+)\]\]|\[#([a-zA-Z0-9_.:-]+)\])$/);
    if (anchorM) {
      pendingAnchor = anchorM[1] || anchorM[2];
      i++;
      continue;
    }

    // Block title (.Title) — ignore role lines like [.themed-svg]
    if (/^\.[^\s.]/.test(trimmed)) {
      pendingCaption = trimmed.slice(1).trim();
      i++;
      continue;
    }

    // Block attribute list [...] (source, cols, options, role)
    if (/^\[[^\]]+\]$/.test(trimmed)) {
      const inner = trimmed.slice(1, -1).trim();
      const sm = inner.match(/^source(?:\s*,\s*([^\],]+))?/i);
      if (sm) {
        pendingLang = (sm[1] || "").trim();
        i++;
        continue;
      }
      if (/cols\s*=/i.test(inner)) {
        const cm = inner.match(/cols\s*=\s*"?([^",]+(?:\s*,\s*[^",]+)*)"?/i);
        if (cm) {
          const spec = cm[1].trim();
          const multM = spec.match(/^(\d+)\*/);
          if (multM) pendingCols = Number(multM[1]);
          else pendingCols = spec.split(",").filter(Boolean).length;
        }
      }
      if (/options\s*=\s*"?[^"]*\bheader\b/i.test(inner) || /%header/i.test(inner)) {
        pendingHasHeader = true;
      }
      i++;
      continue;
    }

    // Listing block ----
    if (trimmed === "----") {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== "----") {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(renderCodeBlock(codeLines.join("\n"), pendingLang));
      pendingLang = "";
      pendingCaption = "";
      continue;
    }

    // Image macro image::path[alt]
    const imgM = trimmed.match(/^image::([^\[]+)\[(.*)\]$/);
    if (imgM) {
      const imgPath = imgM[1].trim();
      const rawAlt = imgM[2].replace(/^"|"$/g, "").split(",")[0].trim();
      const base = (ctx.docsBaseUrl || "").replace(/\/$/, "");
      blocks.push(
        `<div class="mw-message-box ambox-notice"><div class="ambox-title">Diagram: ${escapeHtml(imgPath)}</div><p>${escapeHtml(rawAlt || "Illustrated diagram hosted on the linked Antora 3 docs site.")}${base ? ` (<a class="external" href="${escapeHtml(base)}/" target="_blank" rel="noopener">view on Docs</a>)` : ""}</p></div>`
      );
      i++;
      continue;
    }

    // AsciiDoc Table |===
    if (trimmed === "|===") {
      const rawCells: string[][] = [];
      let currentGroup: string[] = [];
      let firstRowCols = 0;
      i++;
      while (i < lines.length && lines[i].trim() !== "|===") {
        const tl = lines[i].trim();
        if (!tl) {
          if (currentGroup.length) {
            rawCells.push(currentGroup);
            if (!firstRowCols) firstRowCols = currentGroup.length;
            currentGroup = [];
          }
          i++;
          continue;
        }
        if (tl.startsWith("|")) {
          // Split on unescaped | boundaries (skipping literal \|)
          const rowParts = tl
            .slice(1)
            .split(/(?<!\\)\|/)
            .map((c) => c.replace(/\\\|/g, "|").replace(/^[a-z0-9+^.<>]*\s*(?=\S)/i, (p) => (/^(?:\d+\+|\d+\.\d+\+|\^|<|>|a|d|e|h|l|m|s)$/.test(p.trim()) ? "" : p)).trim());
          // If a single line has 2+ cells (e.g. "| H1 | H2 | H3"), treat as one row or append
          if (rowParts.length > 1) {
            if (currentGroup.length) {
              rawCells.push(currentGroup);
              if (!firstRowCols) firstRowCols = currentGroup.length;
              currentGroup = [];
            }
            rawCells.push(rowParts);
            if (!firstRowCols) firstRowCols = rowParts.length;
          } else {
            currentGroup.push(rowParts[0]);
          }
        } else if (currentGroup.length > 0) {
          // Continuation line of previous cell
          currentGroup[currentGroup.length - 1] += " " + tl;
        }
        i++;
      }
      if (currentGroup.length) rawCells.push(currentGroup);
      i++;

      // Normalize rows into uniform grid using pendingCols (from cols=...) or firstRowCols
      let colCount = pendingCols || firstRowCols || 1;
      const rows: string[][] = [];
      if (rawCells.length === 1 && colCount > 1 && rawCells[0].length > colCount) {
        // Pack flat cell list into rows of colCount
        const flat = rawCells[0];
        for (let k = 0; k < flat.length; k += colCount) {
          rows.push(flat.slice(k, k + colCount));
        }
      } else {
        // If each line was a single cell with no blank lines, group them by colCount
        const allSingle = rawCells.length > 1 && rawCells.every((g) => g.length === 1);
        if (allSingle && colCount > 1) {
          const flat = rawCells.map((g) => g[0]);
          for (let k = 0; k < flat.length; k += colCount) {
            rows.push(flat.slice(k, k + colCount));
          }
        } else {
          for (const g of rawCells) {
            if (g.length > colCount) colCount = g.length;
            rows.push(g);
          }
        }
      }

      if (rows.length > 0) {
        const useHeader = pendingHasHeader || rows.length > 1;
        const head = useHeader ? rows[0] : null;
        const body = useHeader ? rows.slice(1) : rows;
        const sticky = ctx.stickyTablesDefault !== false ? " sticky-header" : "";
        const capHtml = pendingCaption ? `<caption>${inline(pendingCaption)}</caption>` : "";
        const theadHtml = head
          ? `<thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead>`
          : "";
        const tbodyHtml = `<tbody>${body
          .map((r) => {
            const padded = [...r];
            while (padded.length < colCount) padded.push("");
            return `<tr>${padded.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`;
          })
          .join("")}</tbody>`;
        blocks.push(
          `<table class="wikitable${sticky} sortable" data-sticky-header="true">${capHtml}${theadHtml}${tbodyHtml}</table>`
        );
      }
      resetPendingTable();
      continue;
    }

    // Admonition NOTE: / TIP: / WARNING: / IMPORTANT: / CAUTION:
    const adm = trimmed.match(/^(NOTE|TIP|WARNING|IMPORTANT|CAUTION):\s*(.+)$/);
    if (adm) {
      const kind = adm[1].toLowerCase();
      const cls = kind === "warning" || kind === "caution" ? "mw-message-box-warning" : kind === "important" ? "mw-message-box-error" : kind === "tip" ? "mw-message-box-success" : "ambox-notice";
      blocks.push(`<div class="mw-message-box ${cls}"><div class="ambox-title">${adm[1]}</div><p>${inline(adm[2])}</p></div>`);
      i++;
      continue;
    }

    // Headings (=, ==, ===, ====)
    const hm = trimmed.match(/^(=+)\s+(.+)$/);
    if (hm) {
      const lvl = Math.min(6, hm[1].length);
      const text = hm[2].trim();
      const id = pendingAnchor || makeHeadingId(text, seen);
      pendingAnchor = "";
      secIdx++;
      if (lvl === 1 && secIdx === 1) {
        // Page title is already rendered by Vector titlebar — skip duplicate H1
        i++;
        continue;
      }
      if (lvl >= 2 && lvl <= 4) toc.push({ id, text, level: lvl - 1, number: String(secIdx), sectionIndex: secIdx });
      sections.push({ index: secIdx, level: lvl, heading: text, id });
      blocks.push(`<div class="mw-heading mw-heading${lvl}"><h${lvl} id="${escapeHtml(id)}">${inline(text)}</h${lvl}></div>`);
      i++;
      continue;
    }

    // Bullet lists
    if (/^\*+\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\*+\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^\*+\s+/, "");
        const catLine = itemText.match(/^Categories:\s*(.+)$/i);
        if (catLine) {
          for (const c of parseKeywords(catLine[1])) categories.add(c);
        }
        items.push(`<li>${inline(itemText)}</li>`);
        i++;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered lists (. item)
    if (/^\.+\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\.+\s+/.test(lines[i].trim())) {
        items.push(`<li>${inline(lines[i].trim().replace(/^\.+\s+/, ""))}</li>`);
        i++;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(=+\s|\*+\s|\.+(?:\s|[^\s.])|----|\|===|\[[^\]]+\]$|image::|NOTE:|TIP:|WARNING:|IMPORTANT:|CAUTION:|:[\w-]+:|\/\/|---+$)/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    if (pLines.length) {
      blocks.push(`<p>${inline(pLines.join(" "))}</p>`);
    } else {
      i++;
    }
  }

  // Extract real categories from attributes (no bogus hardcoded "AsciiDoc" category)
  const attrCats = attrs.get("page-categories") || attrs.get("page-category") || attrs.get("categories");
  if (attrCats) {
    for (const c of parseKeywords(attrCats)) categories.add(c);
  }

  const metadata = normalizePageMetadata({
    description: attrs.get("description"),
    audience: attrs.get("page-audience"),
    usageContext: attrs.get("page-usage-context"),
    status: attrs.get("page-status"),
    diataxis: attrs.get("page-diataxis"),
    docType: attrs.get("page-doc-type"),
    keywords: parseKeywords(attrs.get("page-keywords") || attrs.get("page-tags") || attrs.get("keywords")),
    origAuthor: parseAuthorCredit(attrs.get("page-orig-author")) ?? undefined,
    lastAuthor: parseAuthorCredit(attrs.get("page-last-author")) ?? undefined,
    origCreatedAt: attrs.get("page-created"),
    lastEditedAt: attrs.get("page-last-edited"),
    canonicalDocsUrl: attrs.get("page-canonical-docs-url") || attrs.get("page-source-url"),
  });

  const html = `<div class="mw-asciidoc-badge-line"><span class="hybrid-badge hybrid-badge-docs">AsciiDoc</span> Rendered natively inside the hybrid wiki</div>\n${blocks.join("\n")}`;
  return {
    html,
    plainText: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    toc,
    links: Array.from(links),
    categories: Array.from(categories),
    templates: [],
    antoraRefs,
    redirectTarget: null,
    styles: [],
    noToc: false,
    noEditSection: true,
    sections,
    metadata,
  };
}
