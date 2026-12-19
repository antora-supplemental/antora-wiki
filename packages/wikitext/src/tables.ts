import { sanitizeAttributes } from "./sanitizer.js";

export interface TableParseOptions {
  renderInline: (text: string) => string;
  stickyTablesDefault?: boolean;
}

interface ParsedCell {
  isHeader: boolean;
  attrs: string;
  content: string;
  rowSpan: number;
}

interface ParsedRow {
  attrs: string;
  cells: ParsedCell[];
}

function splitCellLine(line: string, sep: "||" | "!!"): string[] {
  const out: string[] = [];
  let buf = "";
  let inBracket = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "[" && line[i + 1] === "[") {
      inBracket++;
      buf += "[[";
      i++;
      continue;
    }
    if (line[i] === "]" && line[i + 1] === "]") {
      inBracket = Math.max(0, inBracket - 1);
      buf += "]]";
      i++;
      continue;
    }
    if (inBracket === 0 && line.startsWith(sep, i)) {
      out.push(buf);
      buf = "";
      i += sep.length - 1;
      continue;
    }
    buf += line[i];
  }
  out.push(buf);
  return out;
}

function parseCellChunk(chunk: string, isHeader: boolean): ParsedCell {
  // Distinguish "attrs | content" from "[[Link|Label]]"
  let singlePipe = -1;
  let inBracket = 0;
  for (let i = 0; i < chunk.length; i++) {
    if (chunk[i] === "[" && chunk[i + 1] === "[") {
      inBracket++;
      i++;
      continue;
    }
    if (chunk[i] === "]" && chunk[i + 1] === "]") {
      inBracket = Math.max(0, inBracket - 1);
      i++;
      continue;
    }
    if (inBracket === 0 && chunk[i] === "|" && chunk[i + 1] !== "|") {
      singlePipe = i;
      break;
    }
  }
  let attrs = "";
  let content = chunk.trim();
  if (singlePipe >= 0) {
    const candidate = chunk.slice(0, singlePipe).trim();
    if (/^[a-zA-Z][\w-]*\s*=/.test(candidate)) {
      attrs = candidate;
      content = chunk.slice(singlePipe + 1).trim();
    }
  }
  const rsMatch = attrs.match(/\browspan\s*=\s*["']?(\d+)/i);
  const rowSpan = rsMatch ? Math.max(1, parseInt(rsMatch[1], 10)) : 1;
  return { isHeader, attrs, content, rowSpan };
}

/**
 * Parse a MediaWiki pipe table starting at lines[startIdx] (`{|...`).
 * Automatically hoists contiguous leading all-<th> rows (accounting for rowspan) into <thead>
 * so native CSS sticky headers work seamlessly with single- and multi-row headers.
 */
export function parseWikiTable(
  lines: string[],
  startIdx: number,
  opts: TableParseOptions
): { html: string; nextIdx: number } {
  const openAttrsRaw = lines[startIdx].replace(/^\{\|/, "").trim();
  let caption = "";
  const rows: ParsedRow[] = [];
  let curRow: ParsedRow = { attrs: "", cells: [] };
  let i = startIdx + 1;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("|}")) {
      if (curRow.cells.length > 0) rows.push(curRow);
      i++;
      break;
    }

    if (trimmed.startsWith("|+")) {
      caption = trimmed.slice(2).trim();
      i++;
      continue;
    }

    if (trimmed.startsWith("|-")) {
      if (curRow.cells.length > 0) rows.push(curRow);
      curRow = { attrs: trimmed.slice(2).trim(), cells: [] };
      i++;
      continue;
    }

    if (trimmed.startsWith("!")) {
      const rest = trimmed.slice(1);
      for (const chunk of splitCellLine(rest, "!!")) {
        curRow.cells.push(parseCellChunk(chunk, true));
      }
      i++;
      continue;
    }

    if (trimmed.startsWith("|")) {
      const rest = trimmed.slice(1);
      for (const chunk of splitCellLine(rest, "||")) {
        curRow.cells.push(parseCellChunk(chunk, false));
      }
      i++;
      continue;
    }

    // Continuation line for the previous cell
    if (curRow.cells.length > 0 && trimmed.length > 0) {
      const prev = curRow.cells[curRow.cells.length - 1];
      prev.content += "\n" + line;
    }
    i++;
  }

  // Hoist contiguous leading all-header rows into <thead> (respecting rowspan)
  let headerRowCount = 0;
  let pendingRowSpans = 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const allTh = row.cells.length > 0 && row.cells.every((c) => c.isHeader);
    if (allTh || pendingRowSpans > 0) {
      if (!allTh) break;
      headerRowCount++;
      let maxSpan = 1;
      for (const c of row.cells) {
        if (c.rowSpan > maxSpan) maxSpan = c.rowSpan;
      }
      pendingRowSpans = Math.max(pendingRowSpans - 1, maxSpan - 1);
    } else {
      break;
    }
  }
  if (headerRowCount === rows.length) headerRowCount = 0;

  let cleanTableAttrs = sanitizeAttributes(openAttrsRaw, "table");
  const isWikitable = /\bwikitable\b/i.test(cleanTableAttrs);
  const noSticky = /\bno-sticky-header\b/i.test(cleanTableAttrs);
  const explicitSticky = /\b(?:mw-)?sticky-header\b/i.test(cleanTableAttrs);
  const shouldStick = (explicitSticky || (isWikitable && opts.stickyTablesDefault !== false)) && !noSticky;
  if (shouldStick && !cleanTableAttrs.includes("data-sticky-header")) {
    cleanTableAttrs += ' data-sticky-header="true"';
  }

  const renderRow = (row: ParsedRow, inThead: boolean) => {
    const rAttrs = sanitizeAttributes(row.attrs, "tr");
    const cellsHtml = row.cells
      .map((cell) => {
        const tag = cell.isHeader ? "th" : "td";
        let cAttrs = sanitizeAttributes(cell.attrs, tag);
        if (inThead && tag === "th" && !/\bscope=/i.test(cAttrs)) {
          cAttrs += ' scope="col"';
        }
        return `<${tag}${cAttrs}>${opts.renderInline(cell.content)}</${tag}>`;
      })
      .join("");
    return `<tr${rAttrs}>${cellsHtml}</tr>`;
  };

  let html = `<table${cleanTableAttrs}>`;
  if (caption) html += `<caption>${opts.renderInline(caption)}</caption>`;
  if (headerRowCount > 0) {
    html += `<thead>${rows.slice(0, headerRowCount).map((r) => renderRow(r, true)).join("")}</thead>`;
  }
  const bodyRows = rows.slice(headerRowCount);
  if (bodyRows.length > 0) {
    html += `<tbody>${bodyRows.map((r) => renderRow(r, false)).join("")}</tbody>`;
  }
  html += `</table>`;

  return { html, nextIdx: i };
}
