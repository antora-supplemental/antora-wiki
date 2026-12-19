import { evalExpr } from "./expr.js";
import { lcFirst, parseTitle, ucFirst } from "./namespaces.js";
import { escapeHtml } from "./sanitizer.js";
import type { RenderContext } from "./types.js";

const MAX_DEPTH = 16;
const MAX_EXPANSIONS = 300;

export interface ExpandTracker {
  templates: Set<string>;
  antoraRefs: Array<{ coord: string; kind: "link" | "fragment"; section?: string }>;
  expansions: number;
  antoraPlaceholders: Map<string, string>;
}

export function createExpandTracker(): ExpandTracker {
  return {
    templates: new Set<string>(),
    antoraRefs: [],
    expansions: 0,
    antoraPlaceholders: new Map<string, string>(),
  };
}

export function stripForTransclusion(wikitext: string): string {
  // Handle <onlyinclude>...</onlyinclude>
  const onlyMatches: string[] = [];
  const onlyRe = /<onlyinclude>([\s\S]*?)<\/onlyinclude>/gi;
  let om: RegExpExecArray | null;
  while ((om = onlyRe.exec(wikitext)) !== null) {
    onlyMatches.push(om[1]);
  }
  let out = onlyMatches.length > 0 ? onlyMatches.join("") : wikitext;
  out = out.replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, "");
  out = out.replace(/<\/?includeonly>/gi, "");
  return out;
}

export function stripForDirectView(wikitext: string): string {
  return wikitext
    .replace(/<includeonly>[\s\S]*?<\/includeonly>/gi, "")
    .replace(/<\/?(?:noinclude|onlyinclude)>/gi, "");
}

function splitTopLevelPipes(str: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let braceDepth = 0;
  let bracketDepth = 0;
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    const next = str[i + 1];
    if (ch === "{" && next === "{") {
      braceDepth++;
      buf += "{{";
      i += 2;
      continue;
    }
    if (ch === "}" && next === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      buf += "}}";
      i += 2;
      continue;
    }
    if (ch === "[" && next === "[") {
      bracketDepth++;
      buf += "[[";
      i += 2;
      continue;
    }
    if (ch === "]" && next === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      buf += "]]";
      i += 2;
      continue;
    }
    if (ch === "|" && braceDepth === 0 && bracketDepth === 0) {
      parts.push(buf);
      buf = "";
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  parts.push(buf);
  return parts;
}

function findMatchingDoubleBrace(str: string, start: number): number {
  let depth = 0;
  let i = start;
  while (i < str.length - 1) {
    if (str[i] === "{" && str[i + 1] === "{") {
      depth++;
      i += 2;
      continue;
    }
    if (str[i] === "}" && str[i + 1] === "}") {
      depth--;
      if (depth === 0) return i;
      i += 2;
      continue;
    }
    i++;
  }
  return -1;
}

function expandParams(text: string, params: Map<string, string>): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text.startsWith("{{{", i)) {
      let depth = 1;
      let j = i + 3;
      while (j < text.length - 1 && depth > 0) {
        if (text.startsWith("{{{", j)) {
          depth++;
          j += 3;
        } else if (text.startsWith("}}}", j)) {
          depth--;
          if (depth === 0) break;
          j += 3;
        } else if (text.startsWith("{{", j)) {
          let b = 1;
          j += 2;
          while (j < text.length - 1 && b > 0) {
            if (text.startsWith("{{", j)) { b++; j += 2; }
            else if (text.startsWith("}}", j)) { b--; j += 2; }
            else j++;
          }
        } else {
          j++;
        }
      }
      if (depth === 0) {
        const inner = text.slice(i + 3, j);
        const parts = splitTopLevelPipes(inner);
        const key = expandParams(parts[0].trim(), params);
        const fallback = parts.length > 1 ? expandParams(parts.slice(1).join("|"), params) : `{{{${key}}}}`;
        out += params.has(key) ? params.get(key)! : fallback;
        i = j + 3;
        continue;
      }
    }
    out += text[i];
    i++;
  }
  return out;
}

export function expandTemplates(
  source: string,
  ctx: RenderContext,
  tracker: ExpandTracker,
  depth = 0
): string {
  if (depth > MAX_DEPTH) return source;

  // Protect raw blocks from template expansion
  const savedBlocks: string[] = [];
  const mask = (text: string) =>
    text.replace(/<!--[\s\S]*?-->|<(nowiki|pre|syntaxhighlight|source|math|templatestyles)(\s[^>]*)?>[\s\S]*?<\/\1>/gi, (m) => {
      const idx = savedBlocks.length;
      savedBlocks.push(m);
      return `\u0000BLK${idx}\u0000`;
    });
  const unmask = (text: string) => text.replace(/\u0000BLK(\d+)\u0000/g, (_m, n) => savedBlocks[Number(n)] ?? "");

  let input = depth === 0 ? (ctx.isTranscluded ? stripForTransclusion(source) : stripForDirectView(source)) : source;
  input = mask(input);

  let out = "";
  let i = 0;
  while (i < input.length) {
    if (input[i] === "{" && input[i + 1] === "{" && input[i + 2] !== "{") {
      const end = findMatchingDoubleBrace(input, i);
      if (end > i) {
        if (tracker.expansions >= MAX_EXPANSIONS) {
          out += input.slice(i, end + 2);
          i = end + 2;
          continue;
        }
        tracker.expansions++;
        const inner = input.slice(i + 2, end);
        const resolved = evaluateBraceCall(inner, ctx, tracker, depth + 1, unmask);
        out += resolved;
        i = end + 2;
        continue;
      }
    }
    out += input[i];
    i++;
  }

  return unmask(out);
}

function evaluateBraceCall(
  inner: string,
  ctx: RenderContext,
  tracker: ExpandTracker,
  depth: number,
  unmask: (s: string) => string
): string {
  const parts = splitTopLevelPipes(inner);
  const rawHead = expandTemplates(parts[0].trim(), ctx, tracker, depth);
  const headTrim = rawHead.trim();

  // Single-token magic words
  if (parts.length === 1 && !headTrim.includes(":")) {
    const parsed = parseTitle(ctx.title);
    const now = new Date();
    switch (headTrim) {
      case "!": return "|";
      case "=": return "=";
      case "PAGENAME": return parsed.title;
      case "PAGENAMEE": return parsed.title.replace(/ /g, "_");
      case "FULLPAGENAME": return parsed.fullTitle;
      case "FULLPAGENAMEE": return parsed.slug;
      case "BASEPAGENAME": return parsed.baseTitle;
      case "SUBPAGENAME": return parsed.subpageTitle;
      case "NAMESPACE": return parsed.namespaceName;
      case "SUBJECTPAGENAME": return parsed.subjectTitle;
      case "TALKPAGENAME": return parsed.talkTitle;
      case "SITENAME": return ctx.siteName || "Antora Wiki";
      case "CURRENTYEAR": return String(now.getUTCFullYear());
      case "CURRENTMONTH": return String(now.getUTCMonth() + 1).padStart(2, "0");
      case "CURRENTDAY": return String(now.getUTCDate()).padStart(2, "0");
      case "CURRENTTIMESTAMP": return now.toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
      case "REVISIONID": return String(ctx.revisionId ?? 0);
      case "REVISIONUSER": return ctx.revisionUser || "Anonymous";
      case "REVISIONTIMESTAMP": return ctx.revisionTimestamp || "";
      case "NUMBEROFPAGES": return String(ctx.numberOfPages ?? 0);
      case "NUMBEROFARTICLES": return String(ctx.numberOfArticles ?? 0);
      case "toc": case "TOC": return "__TOC__";
    }
  }

  // Parser functions with colon
  const colonIdx = headTrim.indexOf(":");
  if (colonIdx > 0 && headTrim.startsWith("#")) {
    const fn = headTrim.slice(0, colonIdx).toLowerCase();
    const firstArg = headTrim.slice(colonIdx + 1).trim();
    const args = [firstArg, ...parts.slice(1)];

    if (fn === "#if") {
      const cond = expandTemplates(args[0] ?? "", ctx, tracker, depth).trim();
      return cond ? expandTemplates((args[1] ?? "").trim(), ctx, tracker, depth) : expandTemplates((args[2] ?? "").trim(), ctx, tracker, depth);
    }
    if (fn === "#ifeq") {
      const a = expandTemplates(args[0] ?? "", ctx, tracker, depth).trim();
      const b = expandTemplates(args[1] ?? "", ctx, tracker, depth).trim();
      const same = a === b || (a !== "" && b !== "" && Number.isFinite(Number(a)) && Number(a) === Number(b));
      return same ? expandTemplates((args[2] ?? "").trim(), ctx, tracker, depth) : expandTemplates((args[3] ?? "").trim(), ctx, tracker, depth);
    }
    if (fn === "#ifexist") {
      const target = expandTemplates(args[0] ?? "", ctx, tracker, depth).trim();
      const exists = ctx.pageExists ? ctx.pageExists(target) : false;
      return exists ? expandTemplates((args[1] ?? "").trim(), ctx, tracker, depth) : expandTemplates((args[2] ?? "").trim(), ctx, tracker, depth);
    }
    if (fn === "#switch") {
      const needle = expandTemplates(args[0] ?? "", ctx, tracker, depth).trim().toLowerCase();
      let defaultVal = "";
      for (let k = 1; k < args.length; k++) {
        const entry = args[k];
        const eq = entry.indexOf("=");
        if (eq < 0) {
          if (k === args.length - 1) defaultVal = entry.trim();
          continue;
        }
        const key = expandTemplates(entry.slice(0, eq), ctx, tracker, depth).trim().toLowerCase();
        const val = entry.slice(eq + 1).trim();
        if (key === "#default") defaultVal = val;
        else if (key === needle) return expandTemplates(val, ctx, tracker, depth);
      }
      return expandTemplates(defaultVal, ctx, tracker, depth);
    }
    if (fn === "#expr") {
      const exprText = expandTemplates(args[0] ?? "", ctx, tracker, depth);
      return evalExpr(exprText);
    }
    if (fn === "#len") {
      return String(expandTemplates(args[0] ?? "", ctx, tracker, depth).trim().length);
    }
    if (fn === "#sub") {
      const s = expandTemplates(args[0] ?? "", ctx, tracker, depth);
      const start = parseInt(args[1] ?? "0", 10) || 0;
      const len = args[2] !== undefined ? parseInt(args[2], 10) : undefined;
      return len !== undefined ? s.slice(start, start + len) : s.slice(start);
    }
    if (fn === "#replace") {
      const s = expandTemplates(args[0] ?? "", ctx, tracker, depth);
      const from = expandTemplates(args[1] ?? "", ctx, tracker, depth);
      const to = expandTemplates(args[2] ?? "", ctx, tracker, depth);
      return from ? s.split(from).join(to) : s;
    }
    if (fn === "#explode") {
      const s = expandTemplates(args[0] ?? "", ctx, tracker, depth);
      const delim = expandTemplates(args[1] ?? " ", ctx, tracker, depth);
      const idx = parseInt(args[2] ?? "0", 10) || 0;
      const segs = s.split(delim);
      return segs[idx >= 0 ? idx : segs.length + idx] ?? "";
    }
    if (fn === "#time") {
      const fmt = expandTemplates(args[0] ?? "Y-m-d", ctx, tracker, depth).trim();
      const rawDate = expandTemplates(args[1] ?? "", ctx, tracker, depth).trim();
      const d = rawDate ? new Date(rawDate) : new Date();
      if (Number.isNaN(d.getTime())) return rawDate;
      return fmt
        .replace(/Y/g, String(d.getUTCFullYear()))
        .replace(/m/g, String(d.getUTCMonth() + 1).padStart(2, "0"))
        .replace(/d/g, String(d.getUTCDate()).padStart(2, "0"))
        .replace(/H/g, String(d.getUTCHours()).padStart(2, "0"))
        .replace(/i/g, String(d.getUTCMinutes()).padStart(2, "0"));
    }
    if (fn === "#antora") {
      const coord = expandTemplates(args[0] ?? "", ctx, tracker, depth).trim();
      let section = "";
      for (const extra of args.slice(1)) {
        const em = extra.match(/^\s*section\s*=\s*(.+)$/i);
        if (em) section = expandTemplates(em[1], ctx, tracker, depth).trim();
      }
      tracker.antoraRefs.push({ coord, kind: "fragment", section: section || undefined });
      const res = ctx.resolveAntoraFragment ? ctx.resolveAntoraFragment(coord, section || undefined) : null;
      const ph = `\u0000ANTORA${tracker.antoraPlaceholders.size}\u0000`;
      if (!res || res.missing) {
        tracker.antoraPlaceholders.set(
          ph,
          `<div class="mw-message-box mw-message-box-warning"><div class="ambox-title">Antora fragment unavailable</div><p>Coordinate <code>${escapeHtml(coord)}${section ? "#" + escapeHtml(section) : ""}</code> is not in the currently ingested Antora manifest. Build and run <code>antora-wiki antora-sync</code> to populate it.</p></div>`
        );
      } else {
        const driftNote = res.drifted
          ? ` <span class="hybrid-badge hybrid-badge-warn">Manifest drifted</span>`
          : "";
        tracker.antoraPlaceholders.set(
          ph,
          `<div class="mw-antora-fragment" data-antora-coord="${escapeHtml(res.coord)}"><div class="mw-antora-fragment-head"><span><span class="hybrid-badge hybrid-badge-docs">Antora 3</span> <strong>${escapeHtml(res.title)}</strong> <code>${escapeHtml(res.coord)}</code>${driftNote}</span><a class="external" href="${escapeHtml(res.url)}" target="_blank" rel="noopener">Open in Docs</a></div><div class="mw-antora-fragment-body">${res.html}</div></div>`
        );
      }
      return ph;
    }
  }

  // Case / encoding magic words with colon
  if (colonIdx > 0 && !headTrim.startsWith(":")) {
    const fn = headTrim.slice(0, colonIdx).toLowerCase();
    const arg = expandTemplates(headTrim.slice(colonIdx + 1).trim(), ctx, tracker, depth);
    if (fn === "lc") return arg.toLowerCase();
    if (fn === "uc") return arg.toUpperCase();
    if (fn === "ucfirst") return ucFirst(arg);
    if (fn === "lcfirst") return lcFirst(arg);
    if (fn === "urlencode") return encodeURIComponent(arg);
    if (fn === "anchorencode") return arg.replace(/ /g, "_");
    if (fn === "formatnum") {
      const n = Number(arg.replace(/,/g, ""));
      return Number.isFinite(n) ? n.toLocaleString("en-US") : arg;
    }
    if (fn === "padleft") {
      const targetLen = parseInt(parts[1] ?? "0", 10) || 0;
      const ch = parts[2] ?? "0";
      return arg.padStart(targetLen, ch);
    }
  }

  // Template transclusion: {{Name|p1|k=v}} or {{:Main Page}}
  let templateTitle = headTrim;
  if (templateTitle.startsWith(":")) {
    templateTitle = parseTitle(templateTitle.slice(1), 0).fullTitle;
  } else {
    templateTitle = parseTitle(templateTitle, 10).fullTitle;
  }
  tracker.templates.add(templateTitle);

  const body = ctx.getTemplate ? ctx.getTemplate(templateTitle) : null;
  if (body === null || body === undefined) {
    return `[[${templateTitle}|Template:${headTrim.replace(/^:/, "")}]]`;
  }

  const params = new Map<string, string>();
  let posIdx = 1;
  for (let p = 1; p < parts.length; p++) {
    const raw = unmask(parts[p]);
    const eqIdx = raw.indexOf("=");
    if (eqIdx > 0 && /^[a-zA-Z0-9_\- ]+$/.test(raw.slice(0, eqIdx))) {
      const key = raw.slice(0, eqIdx).trim();
      const val = expandTemplates(raw.slice(eqIdx + 1).trim(), ctx, tracker, depth);
      params.set(key, val);
    } else {
      const val = expandTemplates(raw.trim(), ctx, tracker, depth);
      params.set(String(posIdx++), val);
    }
  }

  const stripped = stripForTransclusion(body);
  const substituted = expandParams(stripped, params);
  return expandTemplates(substituted, { ...ctx, isTranscluded: true }, tracker, depth);
}
