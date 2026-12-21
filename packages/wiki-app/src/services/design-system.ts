export interface DesignSystemSpec {
  version: number;
  meta: Record<string, string | number | boolean>;
  typography: Record<string, string | number | boolean>;
  shape: Record<string, string | number | boolean>;
  schemes: Record<string, Record<string, string | number | boolean>>;
  surfaces: Record<string, Record<string, string | number | boolean>>;
}

const UNSAFE_CSS_RE = /<\s*\/?\s*style|url\s*\(\s*['"]?\s*(?:javascript|data|vbscript)\s*:|expression\s*\(|@import\b|[;{}]/i;

function kebabToCamel(key: string): string {
  return key.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function assertSafeCssValue(key: string, val: unknown): string | number | boolean {
  if (typeof val !== "string") return val as number | boolean;
  if (UNSAFE_CSS_RE.test(val)) {
    throw new Error(`Unsafe CSS value for '${key}': ${val}`);
  }
  return val.trim();
}

function stripKdlComments(source: string): string {
  let out = "";
  let i = 0;
  let inString = false;
  let escape = false;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (inString) {
      out += ch;
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

type KdlToken =
  | { type: "nl" | "{" | "}" | "=" }
  | { type: "string" | "ident"; value: string }
  | { type: "number"; value: number }
  | { type: "bool"; value: boolean }
  | { type: "null"; value: null };

interface KdlNode {
  name: string;
  args: Array<string | number | boolean | null>;
  props: Record<string, string | number | boolean | null>;
  children: KdlNode[];
}

function tokenizeKdl(text: string): KdlToken[] {
  const tokens: KdlToken[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }
    if (ch === "\n" || ch === ";") {
      if (tokens.length && tokens[tokens.length - 1].type !== "nl") tokens.push({ type: "nl" });
      i++;
      continue;
    }
    if (ch === "{" || ch === "}" || ch === "=") {
      tokens.push({ type: ch });
      i++;
      continue;
    }
    if (ch === '"') {
      let str = "";
      i++;
      let closed = false;
      while (i < text.length) {
        const c = text[i];
        if (c === "\\") {
          const n = text[i + 1] || "";
          str += n === "n" ? "\n" : n === "r" ? "\r" : n === "t" ? "\t" : n;
          i += 2;
          continue;
        }
        if (c === '"') {
          i++;
          closed = true;
          break;
        }
        str += c;
        i++;
      }
      if (!closed) throw new Error("Unterminated string in KDL design-system spec");
      tokens.push({ type: "string", value: str });
      continue;
    }
    let word = "";
    while (i < text.length && !/[\s;{}=]/.test(text[i])) {
      word += text[i];
      i++;
    }
    if (word === "#true" || word === "true") tokens.push({ type: "bool", value: true });
    else if (word === "#false" || word === "false") tokens.push({ type: "bool", value: false });
    else if (word === "#null" || word === "null") tokens.push({ type: "null", value: null });
    else if (/^-?\d+(?:\.\d+)?$/.test(word)) tokens.push({ type: "number", value: Number(word) });
    else tokens.push({ type: "ident", value: word });
  }
  return tokens;
}

function parseKdlNodes(tokens: KdlToken[], state: { idx: number }, stopAtBrace: boolean): KdlNode[] {
  const nodes: KdlNode[] = [];
  while (state.idx < tokens.length) {
    const tok = tokens[state.idx];
    if (tok.type === "nl") {
      state.idx++;
      continue;
    }
    if (tok.type === "}") {
      if (stopAtBrace) {
        state.idx++;
        return nodes;
      }
      throw new Error("Unexpected closing brace in KDL design-system spec");
    }
    if (tok.type !== "ident") throw new Error(`Expected node name in KDL, got ${tok.type}`);
    const node: KdlNode = { name: tok.value, args: [], props: {}, children: [] };
    state.idx++;
    while (state.idx < tokens.length) {
      const cur = tokens[state.idx];
      if (cur.type === "nl") {
        state.idx++;
        break;
      }
      if (cur.type === "}") break;
      if (cur.type === "{") {
        state.idx++;
        node.children = parseKdlNodes(tokens, state, true);
        continue;
      }
      const next = tokens[state.idx + 1];
      if (cur.type === "ident" && next?.type === "=") {
        const val = tokens[state.idx + 2];
        if (!val || !("value" in val)) throw new Error(`Expected value for '${cur.value}=' in KDL`);
        node.props[cur.value] = val.value;
        state.idx += 3;
        continue;
      }
      if ("value" in cur) {
        node.args.push(cur.value);
        state.idx++;
        continue;
      }
      throw new Error(`Unexpected token '${cur.type}' in KDL`);
    }
    nodes.push(node);
  }
  if (stopAtBrace) throw new Error("Unclosed block brace in KDL design-system spec");
  return nodes;
}

function kvChildren(node: KdlNode): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const child of node.children) {
    if (child.args.length > 0 && child.args[0] !== null) {
      out[kebabToCamel(child.name)] = assertSafeCssValue(child.name, child.args[0]);
    } else {
      for (const [k, v] of Object.entries(child.props)) {
        if (v !== null) out[kebabToCamel(k)] = assertSafeCssValue(k, v);
      }
    }
  }
  return out;
}

export function parseDesignSystemSpec(rawText: string, formatHint: "kdl" | "json" | "" = ""): DesignSystemSpec {
  const text = rawText.trim();
  if (!text) throw new Error("Design-system spec is empty");
  const isJson = formatHint === "json" || (!formatHint && text.startsWith("{"));
  if (isJson) {
    const raw = JSON.parse(text) as Record<string, any>;
    const normMap = (obj: Record<string, any> | undefined) => {
      const out: Record<string, string | number | boolean> = {};
      if (obj && typeof obj === "object") {
        for (const [k, v] of Object.entries(obj)) out[kebabToCamel(k)] = assertSafeCssValue(k, v);
      }
      return out;
    };
    const schemes: Record<string, Record<string, string | number | boolean>> = {};
    for (const [id, vals] of Object.entries(raw.schemes || {})) schemes[id] = normMap(vals as Record<string, any>);
    const surfaces: Record<string, Record<string, string | number | boolean>> = {};
    for (const [id, vals] of Object.entries(raw.surfaces || {})) surfaces[id] = normMap(vals as Record<string, any>);
    const spec: DesignSystemSpec = {
      version: Number(raw.version ?? 1),
      meta: normMap(raw.meta),
      typography: normMap(raw.typography),
      shape: normMap(raw.shape),
      schemes,
      surfaces,
    };
    if (!spec.schemes.light && !spec.schemes.dark) {
      throw new Error("Design-system spec must include light or dark scheme");
    }
    return spec;
  }

  const roots = parseKdlNodes(tokenizeKdl(stripKdlComments(text)), { idx: 0 }, false);
  const root = roots.find((n) => n.name === "design-system");
  if (!root) throw new Error("KDL design-system spec missing root `design-system` node");

  const spec: DesignSystemSpec = {
    version: Number(root.props.version ?? 1),
    meta: {},
    typography: {},
    shape: {},
    schemes: {},
    surfaces: {},
  };
  for (const child of root.children) {
    if (child.name === "meta") spec.meta = kvChildren(child);
    else if (child.name === "typography") spec.typography = kvChildren(child);
    else if (child.name === "shape") spec.shape = kvChildren(child);
    else if (child.name === "scheme" && child.args[0]) {
      spec.schemes[String(child.args[0]).toLowerCase()] = kvChildren(child);
    } else if (child.name === "surface" && child.args[0]) {
      spec.surfaces[String(child.args[0]).toLowerCase()] = kvChildren(child);
    }
  }
  if (!spec.schemes.light && !spec.schemes.dark) {
    throw new Error("Design-system spec must include light or dark scheme");
  }
  return spec;
}

function emitVars(lines: string[], tokens?: Record<string, string | number | boolean>) {
  if (!tokens) return;
  const mapping: Array<[string, string[]]> = [
    ["canvas", ["--hybrid-canvas", "--cs-canvas"]],
    ["elevated", ["--hybrid-elevated", "--cs-elevated"]],
    ["ink", ["--hybrid-ink", "--cs-ink"]],
    ["inkMuted", ["--hybrid-ink-muted", "--cs-ink-muted"]],
    ["border", ["--hybrid-border", "--cs-border"]],
    ["accent", ["--hybrid-accent", "--cs-accent"]],
    ["accentHover", ["--hybrid-accent-hover", "--cs-accent-hover"]],
    ["accentSoft", ["--hybrid-accent-soft", "--cs-accent-soft"]],
    ["link", ["--hybrid-link", "--cs-link"]],
    ["linkHover", ["--hybrid-link-hover", "--cs-link-hover"]],
    ["codeBg", ["--hybrid-code-bg", "--cs-code-bg"]],
    ["codeFg", ["--hybrid-code-fg", "--cs-code-fg"]],
  ];
  for (const [key, vars] of mapping) {
    const val = tokens[key];
    if (val === undefined || val === "") continue;
    const safe = assertSafeCssValue(key, String(val));
    for (const v of vars) lines.push(`  ${v}: ${safe};`);
  }
}

export function compileHybridDesignSystemCss(spec: DesignSystemSpec): string {
  const lines: string[] = [];
  const rootLines: string[] = [];
  emitVars(rootLines, spec.schemes.light);
  if (spec.typography.sans) {
    const f = assertSafeCssValue("sans", String(spec.typography.sans));
    rootLines.push(`  --hybrid-font-sans: "${f}", ui-sans-serif, system-ui, sans-serif;`);
  }
  if (spec.typography.display) {
    const f = assertSafeCssValue("display", String(spec.typography.display));
    rootLines.push(`  --hybrid-font-display: "${f}", ui-sans-serif, system-ui, sans-serif;`);
  }
  if (spec.typography.mono) {
    const f = assertSafeCssValue("mono", String(spec.typography.mono));
    rootLines.push(`  --hybrid-font-mono: "${f}", ui-monospace, monospace;`);
  }
  if (spec.shape.radiusMd) rootLines.push(`  --hybrid-radius: ${assertSafeCssValue("radiusMd", String(spec.shape.radiusMd))};`);
  if (spec.shape.radiusSm) rootLines.push(`  --hybrid-radius-sm: ${assertSafeCssValue("radiusSm", String(spec.shape.radiusSm))};`);
  if (rootLines.length) {
    lines.push(":root {", ...rootLines, "}");
  }
  const darkLines: string[] = [];
  emitVars(darkLines, spec.schemes.dark);
  if (darkLines.length) {
    lines.push("html.dark-theme {", ...darkLines, "}");
  }
  return lines.join("\n");
}

export async function fetchAndCompileDesignSystem(
  url: string,
  fetchFn: typeof fetch = fetch
): Promise<{ css: string; spec: DesignSystemSpec }> {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching design system from ${url}`);
  const text = await res.text();
  const hint: "kdl" | "json" | "" = /\.json(?:5)?(?:[?#]|$)/i.test(url)
    ? "json"
    : /\.kdl(?:[?#]|$)/i.test(url)
      ? "kdl"
      : "";
  const spec = parseDesignSystemSpec(text, hint);
  return { css: compileHybridDesignSystemCss(spec), spec };
}
