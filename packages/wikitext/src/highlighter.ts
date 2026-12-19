import { escapeHtml } from "./sanitizer.js";

const KEYWORDS: Record<string, Set<string>> = {
  js: new Set(["const", "let", "var", "function", "return", "if", "else", "for", "while", "switch", "case", "break", "continue", "import", "export", "from", "default", "async", "await", "new", "class", "extends", "try", "catch", "finally", "throw", "typeof", "instanceof", "true", "false", "null", "undefined", "type", "interface", "enum", "as", "implements"]),
  ts: new Set(["const", "let", "var", "function", "return", "if", "else", "for", "while", "switch", "case", "break", "continue", "import", "export", "from", "default", "async", "await", "new", "class", "extends", "try", "catch", "finally", "throw", "typeof", "instanceof", "true", "false", "null", "undefined", "type", "interface", "enum", "as", "implements", "readonly", "private", "public", "protected"]),
  py: new Set(["def", "class", "return", "if", "elif", "else", "for", "while", "import", "from", "as", "try", "except", "finally", "with", "yield", "lambda", "True", "False", "None", "and", "or", "not", "in", "is", "async", "await"]),
  php: new Set(["function", "class", "return", "if", "elseif", "else", "foreach", "for", "while", "public", "private", "protected", "static", "new", "use", "namespace", "true", "false", "null", "array", "echo", "match"]),
  sql: new Set(["SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "INDEX", "VIRTUAL", "USING", "JOIN", "LEFT", "INNER", "ON", "ORDER", "BY", "GROUP", "LIMIT", "OFFSET", "AND", "OR", "NOT", "NULL", "PRIMARY", "KEY", "TEXT", "INTEGER", "REAL", "BLOB", "UNIQUE", "DEFAULT", "IF", "EXISTS", "AS", "DESC", "ASC"]),
  sh: new Set(["if", "then", "else", "fi", "for", "in", "do", "done", "case", "esac", "export", "local", "echo", "return", "exit", "set", "cd", "curl", "git", "pnpm", "node", "npx", "wrangler"]),
  d: new Set(["import", "module", "void", "auto", "const", "immutable", "struct", "class", "interface", "enum", "return", "if", "else", "foreach", "for", "while", "switch", "case", "break", "true", "false", "null", "pure", "nothrow", "@safe", "unittest", "alias", "template"]),
  go: new Set(["package", "import", "func", "return", "if", "else", "for", "range", "switch", "case", "type", "struct", "interface", "var", "const", "defer", "go", "chan", "map", "true", "false", "nil"]),
  rust: new Set(["fn", "let", "mut", "const", "pub", "struct", "enum", "impl", "trait", "for", "in", "while", "loop", "if", "else", "match", "return", "use", "mod", "async", "await", "true", "false", "Some", "None", "Ok", "Err"]),
};

function normalizeLang(lang: string): string {
  const l = (lang || "").trim().toLowerCase();
  if (l === "typescript" || l === "tsx") return "ts";
  if (l === "javascript" || l === "jsx" || l === "mjs" || l === "cjs") return "js";
  if (l === "bash" || l === "shell" || l === "zsh" || l === "powershell" || l === "ps1") return "sh";
  if (l === "python") return "py";
  if (l === "dlang") return "d";
  if (l === "rs") return "rust";
  if (l === "xml" || l === "svg" || l === "hbs") return "html";
  if (l === "less" || l === "scss") return "css";
  return l;
}

export function highlightCode(code: string, rawLang = ""): string {
  const lang = normalizeLang(rawLang);
  if (!lang || lang === "text" || lang === "plain") {
    return escapeHtml(code);
  }

  if (lang === "diff") {
    return code
      .split("\n")
      .map((line) => {
        const esc = escapeHtml(line);
        if (line.startsWith("+") && !line.startsWith("+++")) return `<span class="tok-add">${esc}</span>`;
        if (line.startsWith("-") && !line.startsWith("---")) return `<span class="tok-del">${esc}</span>`;
        if (line.startsWith("@@") || line.startsWith("diff ")) return `<span class="tok-fn">${esc}</span>`;
        return esc;
      })
      .join("\n");
  }

  const kwSet = KEYWORDS[lang];
  const tokenRe =
    lang === "html"
      ? /(<!--[\s\S]*?-->)|(<\/?[a-zA-Z][\w:-]*)|("[^"]*"|'[^']*')|(\/?>)/g
      : lang === "css"
        ? /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"])*"|'(?:\\.|[^'])*')|(@[a-zA-Z-]+|--[a-zA-Z0-9-]+)|(#[0-9a-fA-F]{3,8}\b)|(\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms)?\b)|([a-zA-Z-]+(?=\s*:))/g
        : lang === "json"
          ? /("(?:\\.|[^"])*")(?=\s*:)|("(?:\\.|[^"])*")|(\b(?:true|false|null)\b)|(-?\b\d+(?:\.\d+)?\b)/g
          : /(\/\/[^\n]*|#[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\.|[^`])*`|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_@][A-Za-z0-9_]*\b)/g;

  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(code)) !== null) {
    if (m.index > last) out += escapeHtml(code.slice(last, m.index));
    const tok = m[0];
    if (lang === "html") {
      if (m[1]) out += `<span class="tok-com">${escapeHtml(tok)}</span>`;
      else if (m[2] || m[4]) out += `<span class="tok-tag">${escapeHtml(tok)}</span>`;
      else if (m[3]) out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
      else out += escapeHtml(tok);
    } else if (lang === "css") {
      if (m[1]) out += `<span class="tok-com">${escapeHtml(tok)}</span>`;
      else if (m[2]) out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
      else if (m[3]) out += `<span class="tok-kw">${escapeHtml(tok)}</span>`;
      else if (m[4] || m[5]) out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
      else if (m[6]) out += `<span class="tok-attr">${escapeHtml(tok)}</span>`;
      else out += escapeHtml(tok);
    } else if (lang === "json") {
      if (m[1]) out += `<span class="tok-attr">${escapeHtml(tok)}</span>`;
      else if (m[2]) out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
      else if (m[3]) out += `<span class="tok-kw">${escapeHtml(tok)}</span>`;
      else if (m[4]) out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
      else out += escapeHtml(tok);
    } else {
      if (m[1] && (tok.startsWith("//") || tok.startsWith("/*") || tok.startsWith("--") || (tok.startsWith("#") && (lang === "py" || lang === "sh" || lang === "yaml" || lang === "yml" || lang === "php")))) {
        out += `<span class="tok-com">${escapeHtml(tok)}</span>`;
      } else if (m[2]) {
        out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
      } else if (m[3]) {
        out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
      } else if (m[4] && kwSet && (kwSet.has(tok) || (lang === "sql" && kwSet.has(tok.toUpperCase())))) {
        out += `<span class="tok-kw">${escapeHtml(tok)}</span>`;
      } else {
        out += escapeHtml(tok);
      }
    }
    last = tokenRe.lastIndex;
  }
  if (last < code.length) out += escapeHtml(code.slice(last));
  return out;
}

export function renderCodeBlock(code: string, lang = ""): string {
  const cleanLang = (lang || "").trim();
  const label = cleanLang ? `<div class="mw-highlight-lang">${escapeHtml(cleanLang)}</div>` : "";
  return `<div class="mw-highlight"${cleanLang ? ` data-lang="${escapeHtml(cleanLang)}"` : ""}>${label}<pre><code>${highlightCode(code.replace(/\n$/, ""), cleanLang)}</code></pre></div>`;
}
