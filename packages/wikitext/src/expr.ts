// Safe recursive-descent arithmetic expression evaluator for {{#expr:...}} (NO eval / Function)
export function evalExpr(input: string): string {
  const tokens = tokenizeExpr(input);
  let pos = 0;

  function peek(): string | undefined {
    return tokens[pos];
  }
  function consume(): string {
    return tokens[pos++];
  }

  function parseComparison(): number {
    let left = parseAdditive();
    while (peek() === "=" || peek() === "!=" || peek() === "<" || peek() === ">" || peek() === "<=" || peek() === ">=") {
      const op = consume();
      const right = parseAdditive();
      if (op === "=") left = left === right ? 1 : 0;
      else if (op === "!=") left = left !== right ? 1 : 0;
      else if (op === "<") left = left < right ? 1 : 0;
      else if (op === ">") left = left > right ? 1 : 0;
      else if (op === "<=") left = left <= right ? 1 : 0;
      else if (op === ">=") left = left >= right ? 1 : 0;
    }
    return left;
  }

  function parseAdditive(): number {
    let left = parseMultiplicative();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseMultiplicative();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseMultiplicative(): number {
    let left = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "mod") {
      const op = consume();
      const right = parsePower();
      if (op === "*") left *= right;
      else if (op === "/") left = right === 0 ? NaN : left / right;
      else left = right === 0 ? NaN : left % right;
    }
    return left;
  }

  function parsePower(): number {
    let left = parseUnary();
    if (peek() === "^") {
      consume();
      const right = parsePower();
      left = Math.pow(left, right);
    }
    return left;
  }

  function parseUnary(): number {
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    if (peek() === "not") {
      consume();
      return parseUnary() ? 0 : 1;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const t = peek();
    if (t === undefined) return 0;
    if (t === "(") {
      consume();
      const v = parseComparison();
      if (peek() === ")") consume();
      return v;
    }
    if (t === "round" || t === "floor" || t === "ceil" || t === "abs") {
      consume();
      const v = parseUnary();
      if (t === "round") return Math.round(v);
      if (t === "floor") return Math.floor(v);
      if (t === "ceil") return Math.ceil(v);
      return Math.abs(v);
    }
    consume();
    const num = Number(t);
    return Number.isFinite(num) ? num : 0;
  }

  if (!tokens.length) return "";
  const val = parseComparison();
  if (!Number.isFinite(val)) return "Expression error";
  return String(Number(val.toFixed(10)));
}

function tokenizeExpr(s: string): string[] {
  const re = /\s*(<=|>=|!=|[+\-*/^()=<>]|mod|not|round|floor|ceil|abs|\d+(?:\.\d+)?)/gi;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    out.push(m[1].toLowerCase());
  }
  return out;
}
