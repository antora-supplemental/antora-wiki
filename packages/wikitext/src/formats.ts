import { renderCodeBlock } from "./highlighter.js";
import { makeHeadingId, parseTitle, slugToHref } from "./namespaces.js";
import { escapeHtml, sanitizeHtml, sanitizeUrl } from "./sanitizer.js";
import type { ContentModel, RenderContext, RenderResult, TocEntry } from "./types.js";
import { parseWikitext } from "./wikitext-parser.js";

export function renderContent(source: string, contentModel: ContentModel, ctx: RenderContext): RenderResult {
  switch (contentModel) {
    case "wikitext":
      return parseWikitext(source, ctx);
    case "markdown":
      return renderMarkdown(source, ctx);
    case "asciidoc":
      return renderAsciiDoc(source, ctx);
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

function renderMarkdown(raw: string, ctx: RenderContext): RenderResult {
  const source = (raw || "").replace(/\r\n/g, "\n");
  const lines = source.split("\n");
  const blocks: string[] = [];
  const toc: TocEntry[] = [];
  const sections: Array<{ index: number; level: number; heading: string; id: string }> = [];
  const links = new Set<string>();
  const categories = new Set<string>();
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
  };
}

function renderAsciiDoc(raw: string, ctx: RenderContext): RenderResult {
  const source = (raw || "").replace(/\r\n/g, "\n");
  const lines = source.split("\n");
  const attrs = new Map<string, string>();
  const blocks: string[] = [];
  const toc: TocEntry[] = [];
  const sections: Array<{ index: number; level: number; heading: string; id: string }> = [];
  const links = new Set<string>();
  const antoraRefs: Array<{ coord: string; kind: "link" | "fragment"; section?: string }> = [];
  const seen = new Map<string, number>();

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
    // xref:coord[label]
    s = s.replace(/xref:([^\s\[]+)\[([^\]]*)\]/g, (_m, coord: string, label: string) => {
      antoraRefs.push({ coord, kind: "link" });
      const r = ctx.resolveAntoraDoc ? ctx.resolveAntoraDoc(coord) : null;
      return `<a class="mw-antora-link" href="${escapeHtml(r?.url || ctx.docsBaseUrl || "#")}" target="_blank" rel="noopener"><span class="mw-antora-badge">Docs</span>${escapeHtml(label || r?.title || coord)}</a>`;
    });
    // wiki:Page[label]
    s = s.replace(/wiki:([^\s\[]+)\[([^\]]*)\]/g, (_m, target: string, label: string) => {
      const p = parseTitle(target);
      links.add(p.slug);
      return `<a href="${slugToHref(target)}">${escapeHtml(label || p.fullTitle)}</a>`;
    });
    // https://url[label]
    s = s.replace(/(https?:\/\/[^\s\[]+)\[([^\]]*)\]/g, (_m, url: string, label: string) => {
      const safe = sanitizeUrl(url);
      return safe ? `<a class="external" href="${escapeHtml(safe)}" target="_blank" rel="noopener">${label || safe}</a>` : label;
    });
    s = s.replace(/\*([^*]+)\*/g, "<strong>$1</strong>");
    s = s.replace(/_([^_]+)_/g, "<em>$1</em>");
    s = s.replace(/\u0000CS(\d+)\u0000/g, (_m, idx) => codeSpans[Number(idx)] ?? "");
    return sanitizeHtml(s);
  };

  let i = 0;
  let secIdx = 0;
  let pendingLang = "";
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }

    // Attribute definitions :key: val
    const am = trimmed.match(/^:([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (am) {
      attrs.set(am[1], am[2]);
      i++;
      continue;
    }

    // [source,lang]
    const sm = trimmed.match(/^\[source(?:\s*,\s*([^\]]+))?\]$/i);
    if (sm) {
      pendingLang = (sm[1] || "").trim();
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
      continue;
    }

    // AsciiDoc Table |===
    if (trimmed === "|===") {
      const rows: string[][] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== "|===") {
        const tl = lines[i].trim();
        if (tl.startsWith("|")) {
          rows.push(tl.slice(1).split("|").map((c) => c.trim()));
        }
        i++;
      }
      i++;
      if (rows.length > 0) {
        const head = rows[0];
        const body = rows.slice(1);
        const sticky = ctx.stickyTablesDefault !== false ? " sticky-header" : "";
        blocks.push(
          `<table class="wikitable${sticky}" data-sticky-header="true"><thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
        );
      }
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
      const id = makeHeadingId(text, seen);
      secIdx++;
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
        items.push(`<li>${inline(lines[i].trim().replace(/^\*+\s+/, ""))}</li>`);
        i++;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Paragraph
    const pLines: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(=+\s|\*+\s|----|\|===|\[source|NOTE:|TIP:|WARNING:|IMPORTANT:|CAUTION:|:[\w-]+:)/.test(lines[i].trim())) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push(`<p>${inline(pLines.join(" "))}</p>`);
  }

  const html = `<div class="mw-asciidoc-badge-line"><span class="hybrid-badge hybrid-badge-docs">AsciiDoc</span> Rendered natively inside the hybrid wiki</div>\n${blocks.join("\n")}`;
  return {
    html,
    plainText: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    toc,
    links: Array.from(links),
    categories: ["AsciiDoc"],
    templates: [],
    antoraRefs,
    redirectTarget: null,
    styles: [],
    noToc: false,
    noEditSection: true,
    sections,
  };
}
