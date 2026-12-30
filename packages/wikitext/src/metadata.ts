import type { PageContextMetadata, StructuredAuthorCredit } from "./types.js";

/**
 * Parse an Antora page-context 0.8 author credit from:
 *   - Structured object (`{ name, harness?, model?, legacyAgent? }`)
 *   - JSON string (`{"name":"Ryan Johnson","harness":"antigravity","model":"gemini-3.5"}`)
 *   - Antora key=value syntax (`name=Ryan Johnson; harness=antigravity; model=gemini-3.5`)
 *   - Legacy syntax (`<Agent> on behalf of <Person>` or `<Person> via <Agent>`)
 *   - Plain human name (`Ryan Johnson`)
 *
 * Keeps `harness` and `model` strictly separated.
 */
export function parseAuthorCredit(
  raw: string | StructuredAuthorCredit | null | undefined
): StructuredAuthorCredit | null {
  if (!raw) return null;
  if (typeof raw === "object") {
    const name = String(raw.name || "").trim();
    if (!name) return null;
    const out: StructuredAuthorCredit = { name };
    if (raw.harness && String(raw.harness).trim()) out.harness = String(raw.harness).trim();
    if (raw.model && String(raw.model).trim()) out.model = String(raw.model).trim();
    if (!out.harness && !out.model && raw.legacyAgent && String(raw.legacyAgent).trim()) {
      out.legacyAgent = String(raw.legacyAgent).trim();
    }
    if (raw.raw && String(raw.raw).trim()) out.raw = String(raw.raw).trim();
    return out;
  }

  const text = String(raw).trim();
  if (!text) return null;

  // JSON form (e.g., stored in orig_author_json)
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as Partial<StructuredAuthorCredit>;
      if (parsed && typeof parsed === "object" && typeof parsed.name === "string") {
        return parseAuthorCredit(parsed as StructuredAuthorCredit);
      }
    } catch {
      // fall through to string parsers
    }
  }

  // Semicolon-separated structured syntax: name=...; harness=...; model=...
  if (text.includes("=") && /(?:^|;)\s*(?:name|harness|model)\s*=/i.test(text)) {
    const parts = text.split(";").map((p) => p.trim()).filter(Boolean);
    let name = "";
    let harness = "";
    let model = "";
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const key = part.slice(0, eq).trim().toLowerCase();
      const val = part.slice(eq + 1).trim();
      if (!val) continue;
      if (key === "name") name = val;
      else if (key === "harness") harness = val;
      else if (key === "model") model = val;
    }
    if (name) {
      const out: StructuredAuthorCredit = { name, raw: text };
      if (harness) out.harness = harness;
      if (model) out.model = model;
      return out;
    }
  }

  // Legacy: `<Agent> on behalf of <Person>`
  const onBehalf = text.match(/^(.+?)\s+on\s+behalf\s+of\s+(.+)$/i);
  if (onBehalf) {
    const legacyAgent = onBehalf[1].trim();
    const name = onBehalf[2].trim();
    if (name) return { name, legacyAgent, raw: text };
  }

  // Legacy: `<Person> via <Agent>`
  const viaMatch = text.match(/^(.+?)\s+via\s+(.+)$/i);
  if (viaMatch) {
    const name = viaMatch[1].trim();
    const legacyAgent = viaMatch[2].trim();
    if (name) return { name, legacyAgent, raw: text };
  }

  return { name: text, raw: text };
}

/**
 * Format an author credit using the exact Antora page-context 0.8 display form:
 *   - Structured: `Ryan Johnson, harness antigravity, agent gemini-3.5`
 *   - Legacy: `Ryan Johnson via Claude`
 *   - Human only: `Ryan Johnson`
 */
export function formatAuthorCredit(credit: StructuredAuthorCredit | string | null | undefined): string {
  const parsed = typeof credit === "string" ? parseAuthorCredit(credit) : credit;
  if (!parsed || !parsed.name) return "";
  if (parsed.harness || parsed.model) {
    const parts = [parsed.name];
    if (parsed.harness) parts.push(`harness ${parsed.harness}`);
    if (parsed.model) parts.push(`agent ${parsed.model}`);
    return parts.join(", ");
  }
  if (parsed.legacyAgent) {
    return `${parsed.name} via ${parsed.legacyAgent}`;
  }
  return parsed.name;
}

/** Serialize a structured author credit to canonical JSON for DB storage (`orig_author_json`). */
export function serializeAuthorCredit(credit: StructuredAuthorCredit | string | null | undefined): string {
  const parsed = typeof credit === "string" ? parseAuthorCredit(credit) : credit;
  if (!parsed || !parsed.name) return "";
  const clean: StructuredAuthorCredit = { name: parsed.name };
  if (parsed.harness) clean.harness = parsed.harness;
  if (parsed.model) clean.model = parsed.model;
  if (!clean.harness && !clean.model && parsed.legacyAgent) clean.legacyAgent = parsed.legacyAgent;
  return JSON.stringify(clean);
}

/** Parse comma-separated keyword strings or arrays with case-insensitive deduplication. */
export function parseKeywords(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(",");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const cleaned = String(item)
      .trim()
      .replace(/^["'`]+|["'`]+$/g, "")
      .trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/** Normalize page metadata: trim strings, normalize keywords & author credits, drop empty fields. */
export function normalizePageMetadata(raw?: Partial<PageContextMetadata> | null): PageContextMetadata {
  if (!raw || typeof raw !== "object") return {};
  const out: PageContextMetadata = {};
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const description = str(raw.description);
  const audience = str(raw.audience);
  const usageContext = str(raw.usageContext);
  const status = str(raw.status);
  const diataxis = str(raw.diataxis);
  const docType = str(raw.docType);
  const origCreatedAt = str(raw.origCreatedAt);
  const lastEditedAt = str(raw.lastEditedAt);
  const canonicalDocsUrl = str(raw.canonicalDocsUrl);
  const keywords = raw.keywords ? parseKeywords(raw.keywords) : [];
  const origAuthor = parseAuthorCredit(raw.origAuthor);
  const lastAuthor = parseAuthorCredit(raw.lastAuthor);

  if (description) out.description = description;
  if (audience) out.audience = audience;
  if (usageContext) out.usageContext = usageContext;
  if (status) out.status = status;
  if (diataxis) out.diataxis = diataxis;
  if (docType) out.docType = docType;
  if (keywords.length) out.keywords = keywords;
  if (origAuthor) out.origAuthor = origAuthor;
  if (lastAuthor) out.lastAuthor = lastAuthor;
  if (origCreatedAt) out.origCreatedAt = origCreatedAt;
  if (lastEditedAt) out.lastEditedAt = lastEditedAt;
  if (canonicalDocsUrl) out.canonicalDocsUrl = canonicalDocsUrl;
  return out;
}
