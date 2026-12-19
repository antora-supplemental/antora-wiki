const ALLOWED_TAGS = new Set([
  "div", "span", "p", "br", "hr", "b", "i", "strong", "em", "u", "s", "del", "ins",
  "sub", "sup", "small", "big", "abbr", "kbd", "samp", "var", "mark", "code", "pre",
  "blockquote", "cite", "q", "dl", "dt", "dd", "ul", "ol", "li", "table", "caption",
  "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col", "h1", "h2", "h3",
  "h4", "h5", "h6", "figure", "figcaption", "details", "summary", "time", "ruby",
  "rt", "rp", "bdi", "bdo", "wbr", "center", "a", "img", "button",
]);

const ALLOWED_ATTRS = new Set([
  "class", "id", "style", "title", "lang", "dir", "colspan", "rowspan", "scope",
  "align", "valign", "width", "height", "role", "tabindex", "open", "href", "target",
  "rel", "src", "alt", "loading", "decoding", "headers", "abbr", "start", "type",
]);

const ALLOWED_STYLE_PROPS = new Set([
  "color", "background", "background-color", "border", "border-top", "border-right",
  "border-bottom", "border-left", "border-color", "border-width", "border-style",
  "border-radius", "border-collapse", "border-spacing", "padding", "padding-top",
  "padding-right", "padding-bottom", "padding-left", "margin", "margin-top",
  "margin-right", "margin-bottom", "margin-left", "text-align", "vertical-align",
  "font-size", "font-weight", "font-style", "font-family", "line-height",
  "letter-spacing", "text-decoration", "text-transform", "white-space", "word-break",
  "overflow-wrap", "width", "min-width", "max-width", "height", "min-height",
  "max-height", "display", "float", "clear", "gap", "flex", "flex-wrap",
  "align-items", "justify-content", "grid-template-columns", "opacity", "list-style",
  "list-style-type", "box-sizing", "vertical-align",
]);

export function decodeCommonEntities(input: string): string {
  return String(input)
    .replace(/&amp;/g, "&")
    .replace(/&middot;/g, "·")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#8217;/g, "’");
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(url: string): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("#") || trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    return trimmed;
  }
  const lower = trimmed.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("mailto:")) {
    return trimmed;
  }
  return "";
}

export function sanitizeStyle(style: string): string {
  const out: string[] = [];
  for (const decl of style.split(";")) {
    const colon = decl.indexOf(":");
    if (colon <= 0) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    const lowerVal = val.toLowerCase();
    if (
      lowerVal.includes("url(") ||
      lowerVal.includes("expression(") ||
      lowerVal.includes("javascript:") ||
      lowerVal.includes("behavior:") ||
      lowerVal.includes("-moz-binding") ||
      lowerVal.includes("@import")
    ) {
      continue;
    }
    out.push(`${prop}: ${val}`);
  }
  return out.join("; ");
}

export function sanitizeAttributes(attrString: string, tag: string): string {
  if (!attrString.trim()) return "";
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const parts: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrString)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? "";
    if (name.startsWith("on")) continue;
    const isDataOrAria = name.startsWith("data-") || name.startsWith("aria-");
    if (!isDataOrAria && !ALLOWED_ATTRS.has(name)) continue;

    if (name === "href" || name === "src") {
      const safe = sanitizeUrl(val);
      if (!safe) continue;
      parts.push(`${name}="${escapeHtml(safe)}"`);
      continue;
    }
    if (name === "style") {
      const safe = sanitizeStyle(val);
      if (!safe) continue;
      parts.push(`style="${escapeHtml(safe)}"`);
      continue;
    }
    if (name === "target" && tag === "a") {
      if (val === "_blank" || val === "_self") parts.push(`target="${val}"`);
      continue;
    }
    if (m[2] === undefined && m[3] === undefined && m[4] === undefined) {
      parts.push(name);
    } else {
      parts.push(`${name}="${escapeHtml(val)}"`);
    }
  }
  return parts.length ? " " + parts.join(" ") : "";
}

export function sanitizeHtml(html: string): string {
  // Remove dangerous element blocks entirely
  let out = html.replace(/<(script|style|iframe|object|embed|applet|form|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, "");
  out = out.replace(/<(script|style|iframe|object|embed|applet|form|input|textarea|select|meta|link|base)[^>]*\/?>/gi, "");

  return out.replace(/<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^<>]*)?)\s*(\/?)>/g, (full, rawTag, attrs, selfClose) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }
    if (full.startsWith("</")) {
      return `</${tag}>`;
    }
    const cleanAttrs = sanitizeAttributes(attrs || "", tag);
    const closing = selfClose === "/" || tag === "br" || tag === "hr" || tag === "img" || tag === "col" || tag === "wbr" ? " /" : "";
    return `<${tag}${cleanAttrs}${closing}>`;
  });
}

export function sanitizeTemplateStyles(css: string, scopeSelector = ".mw-parser-output"): string {
  const cleaned = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import[^;]*;/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/url\s*\(\s*["']?data:/gi, "url(about:blank");

  return cleaned.replace(/([^{}]+)\{/g, (_m, sel: string) => {
    const trimmed = sel.trim();
    if (trimmed.startsWith("@")) return `${trimmed} {`;
    const scoped = trimmed
      .split(",")
      .map((s) => `${scopeSelector} ${s.trim()}`)
      .join(", ");
    return `${scoped} {`;
  });
}
