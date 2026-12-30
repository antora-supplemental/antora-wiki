import { escapeHtml } from "./sanitizer.js";

export interface DiffRow {
  type: "context" | "added" | "deleted" | "changed";
  leftLineNo: number | null;
  rightLineNo: number | null;
  leftHtml: string;
  rightHtml: string;
}

function lcsMatrix<T>(a: T[], b: T[]): number[][] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp;
}

function inlineWordDiff(left: string, right: string): { leftHtml: string; rightHtml: string } {
  const a = left.split(/(\s+)/);
  const b = right.split(/(\s+)/);
  if (a.length > 160 || b.length > 160) {
    return {
      leftHtml: `<del class="diffchange">${escapeHtml(left)}</del>`,
      rightHtml: `<ins class="diffchange">${escapeHtml(right)}</ins>`,
    };
  }
  const dp = lcsMatrix(a, b);
  let i = a.length;
  let j = b.length;
  const leftParts: string[] = [];
  const rightParts: string[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      leftParts.push(escapeHtml(a[i - 1]));
      rightParts.push(escapeHtml(b[j - 1]));
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      rightParts.push(`<ins class="diffchange">${escapeHtml(b[j - 1])}</ins>`);
      j--;
    } else {
      leftParts.push(`<del class="diffchange">${escapeHtml(a[i - 1])}</del>`);
      i--;
    }
  }
  return {
    leftHtml: leftParts.reverse().join(""),
    rightHtml: rightParts.reverse().join(""),
  };
}

export function computeDiff(oldText: string, newText: string): DiffRow[] {
  const a = (oldText || "").replace(/\r\n/g, "\n").split("\n");
  const b = (newText || "").replace(/\r\n/g, "\n").split("\n");
  const dp = lcsMatrix(a, b);

  type Op = { kind: "eq" | "del" | "add"; left?: string; right?: string; li?: number; ri?: number };
  const ops: Op[] = [];
  let i = a.length;
  let j = b.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      ops.push({ kind: "eq", left: a[i - 1], right: b[j - 1], li: i, ri: j });
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      ops.push({ kind: "add", right: b[j - 1], ri: j });
      j--;
    } else {
      ops.push({ kind: "del", left: a[i - 1], li: i });
      i--;
    }
  }
  ops.reverse();

  const rows: DiffRow[] = [];
  let k = 0;
  while (k < ops.length) {
    const op = ops[k];
    if (op.kind === "eq") {
      rows.push({
        type: "context",
        leftLineNo: op.li!,
        rightLineNo: op.ri!,
        leftHtml: escapeHtml(op.left!),
        rightHtml: escapeHtml(op.right!),
      });
      k++;
    } else if (op.kind === "del" && ops[k + 1]?.kind === "add") {
      const next = ops[k + 1];
      const w = inlineWordDiff(op.left!, next.right!);
      rows.push({
        type: "changed",
        leftLineNo: op.li!,
        rightLineNo: next.ri!,
        leftHtml: w.leftHtml,
        rightHtml: w.rightHtml,
      });
      k += 2;
    } else if (op.kind === "del") {
      rows.push({
        type: "deleted",
        leftLineNo: op.li!,
        rightLineNo: null,
        leftHtml: escapeHtml(op.left!),
        rightHtml: "",
      });
      k++;
    } else {
      rows.push({
        type: "added",
        leftLineNo: null,
        rightLineNo: op.ri!,
        leftHtml: "",
        rightHtml: escapeHtml(op.right!),
      });
      k++;
    }
  }
  return rows;
}

export function renderDiffTable(rows: DiffRow[]): string {
  const hasChanges = rows.some((r) => r.type !== "context");
  if (!hasChanges) {
    return `<div class="mw-message-box ambox-notice"><p>No difference between these revisions.</p></div>`;
  }
  const body = rows
    .map((r) => {
      const lClass = r.type === "deleted" || r.type === "changed" ? "diff-deletedline" : "diff-context";
      const rClass = r.type === "added" || r.type === "changed" ? "diff-addedline" : "diff-context";
      const lMark = r.type === "deleted" || r.type === "changed" ? "−" : "";
      const rMark = r.type === "added" || r.type === "changed" ? "+" : "";
      return `<tr><td class="diff-lineno">${r.leftLineNo ?? ""}</td><td class="diff-marker">${lMark}</td><td class="${lClass}">${r.leftHtml}</td><td class="diff-lineno">${r.rightLineNo ?? ""}</td><td class="diff-marker">${rMark}</td><td class="${rClass}">${r.rightHtml}</td></tr>`;
    })
    .join("");
  return `<div class="mw-table-wrap"><table class="mw-diff" aria-label="Revision diff"><tbody>${body}</tbody></table></div>`;
}
