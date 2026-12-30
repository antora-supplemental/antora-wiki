import { renderCodeBlock } from "./highlighter.js";
import { normalizePageMetadata, parseAuthorCredit, parseKeywords } from "./metadata.js";
import { makeHeadingId, parseTitle, slugToHref } from "./namespaces.js";
import { escapeHtml, sanitizeHtml, sanitizeUrl } from "./sanitizer.js";
import type { PageContextMetadata, RenderContext, RenderResult, TocEntry } from "./types.js";

const ADMONITION_KINDS = new Set([
  "note",
  "tip",
  "info",
  "warning",
  "caution",
  "important",
  "danger",
]);

function parseSdlProps(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z_][A-Za-z0-9_-]*)\s*(?:=\s*|\s+)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s\],]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    let val = m[2];
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).replace(/\\(["'\\])/g, "$1");
    }
    out[m[1]] = val;
  }
  return out;
}

function parseSdlList(raw: string): string[] {
  const items: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^,\s]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const val = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (val) items.push(val);
  }
  return items;
}

function parseSdlFrontmatter(block: string): {
  metadata: PageContextMetadata;
  categories: string[];
  vars: Map<string, string>;
} {
  const meta: PageContextMetadata = {};
  const categories = new Set<string>();
  const vars = new Map<string, string>();
  const lines = block.replace(/\r\n/g, "\n").split("\n");

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) continue;

    // Nested SDL block: author { ... } / orig_author { ... } / last_author { ... }
    const blk = trimmed.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s*\{\s*(.*)$/);
    if (blk) {
      const key = blk[1].toLowerCase();
      let body = blk[2];
      if (!body.includes("}")) {
        const parts = [body];
        i++;
        while (i < lines.length && !lines[i].includes("}")) {
          parts.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          parts.push(lines[i].slice(0, lines[i].indexOf("}")));
        }
        body = parts.join(" ");
      } else {
        body = body.slice(0, body.indexOf("}"));
      }
      const props = parseSdlProps(body);
      if (key === "author" || key === "orig_author" || key === "orig-author") {
        const credit = parseAuthorCredit({
          name: props.name || "",
          harness: props.harness,
          model: props.model,
        });
        if (credit) meta.origAuthor = credit;
      } else if (key === "last_author" || key === "last-author") {
        const credit = parseAuthorCredit({
          name: props.name || "",
          harness: props.harness,
          model: props.model,
        });
        if (credit) meta.lastAuthor = credit;
      }
      continue;
    }

    const kv = trimmed.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s+(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const rest = kv[2].trim();
    const unquote = (s: string) =>
      (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))
        ? s.slice(1, -1).replace(/\\(["'\\])/g, "$1")
        : s;
    const val = unquote(rest);
    vars.set(kv[1], val);

    switch (key) {
      case "description":
        meta.description = val;
        break;
      case "audience":
      case "page-audience":
        meta.audience = val;
        break;
      case "usage_context":
      case "usage-context":
      case "page-usage-context":
        meta.usageContext = val;
        break;
      case "status":
      case "page-status":
        meta.status = val;
        break;
      case "diataxis":
      case "page-diataxis":
        meta.diataxis = val;
        break;
      case "doc_type":
      case "doc-type":
      case "page-doc-type":
        meta.docType = val;
        break;
      case "date":
      case "created":
      case "orig_created_at":
      case "page-created":
        meta.origCreatedAt = val;
        break;
      case "last_edited":
      case "last-edited":
      case "page-last-edited":
        meta.lastEditedAt = val;
        break;
      case "canonical_docs_url":
      case "canonical-docs-url":
      case "page-canonical-docs-url":
        meta.canonicalDocsUrl = val;
        break;
      case "orig_author":
      case "orig-author":
      case "page-orig-author": {
        const c = parseAuthorCredit(val);
        if (c) meta.origAuthor = c;
        break;
      }
      case "last_author":
      case "last-author":
      case "page-last-author": {
        const c = parseAuthorCredit(val);
        if (c) meta.lastAuthor = c;
        break;
      }
      case "tags":
      case "keywords":
      case "page-keywords":
        meta.keywords = parseKeywords([...(meta.keywords || []), ...parseSdlList(rest)]);
        break;
      case "categories":
      case "category":
      case "page-categories":
        for (const cat of parseSdlList(rest)) categories.add(cat);
        break;
      default:
        break;
    }
  }

  return { metadata: normalizePageMetadata(meta), categories: Array.from(categories), vars };
}

/**
 * Pure-TypeScript CentrMark (.cmk) parser & safe HTML renderer.
 * Compatible with Cloudflare Workers and Node 24 without spawning native binaries.
 * Implements core grammar from dev-centr/centrmark/spec/formal_grammar.ebnf:
 *   - SDL frontmatter (`--- ... ---`)
 *   - Headings (`#`..`######`)
 *   - Fenced blockquotes (`((` ... `))`, nestable)
 *   - Fenced code blocks (```` ```lang ````) & raw language islands (`::: lang id ... :::`)
 *   - Void directives (`:: toc`, `:: include`, `:: set`, `::: include`, `::: set`)
 *   - Block directives (`::: warning/note/tip/tabs/tab/checklist/diagram/animation ... :::`)
 *   - Inline directives (`@badge[color="..."](text)`, `@mention[user="..."]`)
 *   - Semantic Links (`[[url | label]]`)
 *   - Variable refs (`${name}`)
 *   - Lists (`*`, `-`, `+`, `0.`, `1.`), `+` list continuations, `~ term` definition lists
 *   - GFM pipe tables
 */
export function renderCentrMark(raw: string, ctx: RenderContext): RenderResult {
  let source = (raw || "").replace(/\r\n/g, "\n");
  let metadata: PageContextMetadata = {};
  const categories = new Set<string>();
  const vars = new Map<string, string>();

  const fmMatch = source.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (fmMatch) {
    const parsed = parseSdlFrontmatter(fmMatch[1]);
    metadata = parsed.metadata;
    for (const c of parsed.categories) categories.add(c);
    for (const [k, v] of parsed.vars.entries()) vars.set(k, v);
    source = source.slice(fmMatch[0].length);
  }

  const toc: TocEntry[] = [];
  const sections: Array<{ index: number; level: number; heading: string; id: string }> = [];
  const links = new Set<string>();
  const antoraRefs: Array<{ coord: string; kind: "link" | "fragment"; section?: string }> = [];
  const seen = new Map<string, number>();
  let secIdx = 0;

  const renderInline = (text: string): string => {
    // 1. Interpolate ${var} outside code spans
    const codeSpans: string[] = [];
    let s = text.replace(/`([^`]+)`/g, (_m, code: string) => {
      const idx = codeSpans.push(`<code>${escapeHtml(code)}</code>`) - 1;
      return `\u0000CS${idx}\u0000`;
    });

    s = s.replace(/\$\{([A-Za-z_][A-Za-z0-9_-]*)\}/g, (m, name: string) => vars.get(name) ?? m);
    s = escapeHtml(s);

    const anchorSpans: string[] = [];
    const stash = (html: string) => {
      const idx = anchorSpans.push(html) - 1;
      return `\u0000AS${idx}\u0000`;
    };

    // Semantic links: [[target | label]]
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, rawTarget: string, rawLabel?: string) => {
      const target = rawTarget.trim();
      const label = (rawLabel ?? "").trim();
      if (/^https?:\/\//i.test(target)) {
        const safe = sanitizeUrl(target);
        return safe
          ? stash(`<a class="external cmk-semantic-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener">${label || escapeHtml(target)}</a>`)
          : label || escapeHtml(target);
      }
      if (/^(?:docs|antora):/i.test(target)) {
        const coord = target.replace(/^(?:docs|antora):/i, "").trim();
        antoraRefs.push({ coord, kind: "link" });
        const r = ctx.resolveAntoraDoc ? ctx.resolveAntoraDoc(coord) : null;
        return stash(
          `<a class="mw-antora-link" href="${escapeHtml(r?.url || ctx.docsBaseUrl || "#")}" target="_blank" rel="noopener"><span class="mw-antora-badge">Docs</span>${label || escapeHtml(r?.title || coord)}</a>`
        );
      }
      if (/^Category:/i.test(target)) {
        categories.add(target.replace(/^Category:/i, "").trim());
        return "";
      }
      const p = parseTitle(target);
      links.add(p.slug);
      const exists = ctx.pageExists ? ctx.pageExists(p.slug) : true;
      return stash(`<a class="cmk-semantic-link${exists ? "" : " new"}" href="${slugToHref(target)}">${label || escapeHtml(p.fullTitle)}</a>`);
    });

    // Inline directives: @name[props](content)
    s = s.replace(
      /@([A-Za-z][A-Za-z0-9_-]*)(?:\[([^\]]*)\])?(?:\(([^)]*)\))?/g,
      (full, name: string, propsRaw?: string, body?: string) => {
        // Avoid matching email addresses like foo@bar.com
        const lower = name.toLowerCase();
        if (!propsRaw && body === undefined) return full;
        const props = propsRaw ? parseSdlProps(propsRaw.replace(/&quot;/g, '"').replace(/&#39;/g, "'")) : {};
        if (lower === "badge") {
          const color = props.color ? ` data-color="${escapeHtml(props.color)}"` : "";
          return stash(`<span class="cmk-badge"${color}>${body || props.label || ""}</span>`);
        }
        if (lower === "mention") {
          const user = props.user || body || name;
          return stash(`<span class="cmk-mention">@${escapeHtml(user)}</span>`);
        }
        return stash(
          `<span class="cmk-inline-directive" data-directive="${escapeHtml(lower)}">${body || props.label || escapeHtml(name)}</span>`
        );
      }
    );

    // Markdown links [label](url)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
      const safe = sanitizeUrl(url);
      return safe
        ? stash(`<a class="${safe.startsWith("http") ? "external" : ""}" href="${escapeHtml(safe)}"${safe.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${label}</a>`)
        : label;
    });

    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    s = s.replace(/(^|[\s(\[])_([^_\n]+)_(?=$|[\s.,;:!?)\]])/g, "$1<em>$2</em>");

    s = s.replace(/\u0000AS(\d+)\u0000/g, (_m, idx) => anchorSpans[Number(idx)] ?? "");
    s = s.replace(/\u0000CS(\d+)\u0000/g, (_m, idx) => codeSpans[Number(idx)] ?? "");
    return sanitizeHtml(s);
  };

  const renderBlocks = (lines: string[], nested = false): string => {
    const out: string[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        i++;
        continue;
      }

      // Code fence ```lang
      const codeFence = trimmed.match(/^(`{3,})\s*([^\s`]*)\s*$/);
      if (codeFence) {
        const fence = codeFence[1];
        const lang = codeFence[2] || "";
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && lines[i].trim() !== fence) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        out.push(renderCodeBlock(codeLines.join("\n"), lang));
        continue;
      }

      // Fenced blockquote (( ... ))
      if (trimmed === "((") {
        let depth = 1;
        const inner: string[] = [];
        i++;
        while (i < lines.length && depth > 0) {
          const t = lines[i].trim();
          if (t === "((") {
            depth++;
            inner.push(lines[i]);
          } else if (t === "))") {
            depth--;
            if (depth > 0) inner.push(lines[i]);
          } else {
            inner.push(lines[i]);
          }
          i++;
        }
        out.push(`<blockquote class="cmk-blockquote">${renderBlocks(inner, true)}</blockquote>`);
        continue;
      }

      // Void directives: :: name [props] or ::: include/set ...
      const voidDir = trimmed.match(/^(:{2,})\s*([A-Za-z][A-Za-z0-9_-]*)(?:\s+(.*))?$/);
      if (
        voidDir &&
        (voidDir[1].length === 2 || voidDir[2].toLowerCase() === "include" || voidDir[2].toLowerCase() === "set")
      ) {
        const name = voidDir[2].toLowerCase();
        const tail = (voidDir[3] || "").trim();
        const propsRaw = tail.startsWith("[") && tail.endsWith("]") ? tail.slice(1, -1) : tail;
        const props = parseSdlProps(propsRaw);
        if (name === "set") {
          for (const [k, v] of Object.entries(props)) vars.set(k, v);
        } else if (name === "toc") {
          out.push(`\u0000CMK_TOC\u0000`);
        } else if (name === "include") {
          const file = props.file || tail || "partial";
          out.push(`<div class="cmk-include" data-file="${escapeHtml(file)}">Include: <code>${escapeHtml(file)}</code></div>`);
        } else {
          out.push(`<div class="cmk-void-directive" data-directive="${escapeHtml(name)}">${escapeHtml(name)}</div>`);
        }
        i++;
        continue;
      }

      // Block directive: ::: name [props] ... ::: (or ::: lang <id> [props] ... :::)
      const blkDir = trimmed.match(/^(:{3,})\s*([A-Za-z][A-Za-z0-9_-]*)(?:\s+(.*))?$/);
      if (blkDir) {
        const fence = blkDir[1];
        const name = blkDir[2].toLowerCase();
        const tail = (blkDir[3] || "").trim();
        const inner: string[] = [];
        i++;
        while (i < lines.length && lines[i].trim() !== fence) {
          inner.push(lines[i]);
          i++;
        }
        i++;

        // Language island: ::: lang <id> [props]
        if (name === "lang") {
          const langMatch = tail.match(/^([A-Za-z0-9_-]+)/);
          const langId = langMatch ? langMatch[1] : "text";
          out.push(
            `<pre class="cmk-lang-island mw-code" data-lang="${escapeHtml(langId)}"><code>${escapeHtml(inner.join("\n"))}</code></pre>`
          );
          continue;
        }

        const propsMatch = tail.match(/\[([^\]]*)\]/);
        const props = propsMatch ? parseSdlProps(propsMatch[1]) : parseSdlProps(tail);

        if (ADMONITION_KINDS.has(name)) {
          const title = props.title || name.charAt(0).toUpperCase() + name.slice(1);
          const boxCls =
            name === "warning" || name === "caution"
              ? "mw-message-box-warning"
              : name === "danger" || name === "important"
                ? "mw-message-box-error"
                : name === "tip"
                  ? "mw-message-box-success"
                  : "ambox-notice";
          out.push(
            `<aside class="mw-message-box ${boxCls} cmk-admonition cmk-admonition-${escapeHtml(name)}"><div class="ambox-title cmk-admonition-title">${escapeHtml(title)}</div><div class="cmk-admonition-body">${renderBlocks(inner, true)}</div></aside>`
          );
        } else if (name === "tabs") {
          const syncAttr = props.sync ? ` data-sync="${escapeHtml(props.sync)}"` : "";
          out.push(`<div class="cmk-tabs"${syncAttr}>${renderBlocks(inner, true)}</div>`);
        } else if (name === "tab") {
          const label = props.label || "Tab";
          out.push(
            `<section class="cmk-tab" data-label="${escapeHtml(label)}"><h4 class="cmk-tab-label">${escapeHtml(label)}</h4>${renderBlocks(inner, true)}</section>`
          );
        } else if (name === "checklist") {
          const typeAttr = props.type ? ` data-type="${escapeHtml(props.type)}"` : "";
          const items = inner
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => {
              const cm = l.match(/^\[([ xX\-/])\]\s+(.*)$/);
              if (!cm) return `<li>${renderInline(l)}</li>`;
              const mark = cm[1].toLowerCase();
              const state =
                mark === "x"
                  ? "done"
                  : mark === "-"
                    ? "blocked"
                    : mark === "/"
                      ? "in-progress"
                      : "unchecked";
              const checked = mark === "x" ? " checked" : "";
              return `<li class="cmk-check-${state}"><input type="checkbox" disabled${checked} /> ${renderInline(cm[2])}</li>`;
            });
          out.push(`<ul class="cmk-checklist"${typeAttr}>${items.join("")}</ul>`);
        } else if (name === "diagram") {
          const fmt = props.format || "text";
          out.push(
            `<figure class="cmk-diagram" data-format="${escapeHtml(fmt)}">${props.title ? `<figcaption>${escapeHtml(props.title)}</figcaption>` : ""}<pre class="mw-code" data-lang="${escapeHtml(fmt)}"><code>${escapeHtml(inner.join("\n"))}</code></pre></figure>`
          );
        } else if (name === "animation") {
          const src = props.src ? sanitizeUrl(props.src) : "";
          const fmt = props.format || "animation";
          out.push(
            `<figure class="cmk-animation" data-format="${escapeHtml(fmt)}">${
              src
                ? `<a class="external" href="${escapeHtml(src)}" target="_blank" rel="noopener">${escapeHtml(props.title || src)}</a>`
                : escapeHtml(props.title || "Animation embed")
            }</figure>`
          );
        } else {
          out.push(
            `<div class="cmk-directive cmk-directive-${escapeHtml(name)}">${renderBlocks(inner, true)}</div>`
          );
        }
        continue;
      }

      // Headings
      const hm = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hm) {
        const lvl = hm[1].length;
        const text = hm[2].trim();
        const id = makeHeadingId(text, seen);
        if (!nested) {
          secIdx++;
          if (lvl >= 2 && lvl <= 4) {
            toc.push({ id, text, level: lvl - 1, number: String(secIdx), sectionIndex: secIdx });
          }
          sections.push({ index: secIdx, level: lvl, heading: text, id });
        }
        out.push(`<div class="mw-heading mw-heading${lvl}"><h${lvl} id="${escapeHtml(id)}">${renderInline(text)}</h${lvl}></div>`);
        i++;
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(trimmed)) {
        out.push("<hr />");
        i++;
        continue;
      }

      // Definition list: ~ term \n indented def
      if (trimmed.startsWith("~ ")) {
        const dls: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith("~ ")) {
          const term = lines[i].trim().slice(2).trim();
          i++;
          const defLines: string[] = [];
          while (i < lines.length && /^\s{2,}/.test(lines[i])) {
            defLines.push(lines[i].trim());
            i++;
          }
          dls.push(`<dt>${renderInline(term)}</dt><dd>${renderInline(defLines.join(" "))}</dd>`);
        }
        out.push(`<dl class="cmk-deflist">${dls.join("")}</dl>`);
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
        const sticky = ctx.stickyTablesDefault !== false ? " sticky-header" : "";
        out.push(
          `<table class="wikitable${sticky}" data-sticky-header="true"><thead><tr>${headerCells.map((c) => `<th scope="col">${renderInline(c)}</th>`).join("")}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
        );
        continue;
      }

      // Lists (*, -, +, 0., 1.) with `+` list continuation
      if (/^(?:[-*+]|\d+\.)\s+/.test(trimmed)) {
        const ordered = /^\d+\./.test(trimmed);
        const tag = ordered ? "ol" : "ul";
        const items: string[] = [];
        while (i < lines.length && (ordered ? /^\d+\.\s+/.test(lines[i].trim()) : /^[-*+]\s+/.test(lines[i].trim()))) {
          let itemHtml = renderInline(lines[i].trim().replace(/^(?:[-*+]|\d+\.)\s+/, ""));
          i++;
          // Handle CentrMark `+` list continuation
          while (i < lines.length && lines[i].trim() === "+") {
            i++;
            const cont: string[] = [];
            while (i < lines.length && lines[i].trim() && lines[i].trim() !== "+" && !/^(?:[-*+]|\d+\.)\s+/.test(lines[i].trim())) {
              cont.push(lines[i]);
              i++;
            }
            if (cont.length) {
              itemHtml += `<div class="cmk-list-continuation">${renderBlocks(cont, true)}</div>`;
            }
          }
          items.push(`<li>${itemHtml}</li>`);
        }
        out.push(`<${tag}>${items.join("")}</${tag}>`);
        continue;
      }

      // Paragraph
      const pLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6}\s|`{3,}|\(\(|::|:::|~ |[-*+]\s|\d+\.\s|---+$)/.test(lines[i].trim())
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      if (pLines.length) {
        out.push(`<p>${renderInline(pLines.join(" "))}</p>`);
      } else {
        i++;
      }
    }

    return out.join("\n");
  };

  let html = renderBlocks(source.split("\n"));
  if (html.includes("\u0000CMK_TOC\u0000")) {
    const tocHtml = toc.length
      ? `<nav class="cmk-toc toc" aria-label="Table of contents"><div class="toctitle">Contents</div><ul>${toc
          .map((t) => `<li class="toclevel-${t.level}"><a href="#${escapeHtml(t.id)}">${escapeHtml(t.text)}</a></li>`)
          .join("")}</ul></nav>`
      : "";
    html = html.replace(/\u0000CMK_TOC\u0000/g, tocHtml);
  }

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
