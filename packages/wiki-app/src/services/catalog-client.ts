import type { WikiRepository } from "../db/repository.js";
import { fetchAndCompileDesignSystem } from "./design-system.js";
import type { TenantRepository } from "./tenant.js";

export const DEFAULT_WIKI_CATALOG_URL =
  "https://registry.antora-supplemental.org/api/catalog/v1/snapshot?target=wiki";

export const DECLARATIVE_WIKI_KINDS = new Set([
  "design-system",
  "paint",
  "wiki-template-pack",
]);

export interface CatalogPreview {
  url: string;
  caption?: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  title: string;
  summary: string;
  ecosystem: string;
  kind: string;
  version: string;
  repo: string;
  homepage: string;
  tags: string[];
  previews: CatalogPreview[];
  targets: string[];
  updatedAt: string;
  facets?: Record<string, unknown>;
}

export interface CatalogFetchResult {
  notModified: boolean;
  etag: string | null;
  revision: string | null;
  items: CatalogItem[];
}

export interface TemplatePackEntry {
  name: string;
  content: string;
  summary?: string;
}

export interface InstallArtifactInput {
  kind: string;
  designSystemUrl?: string;
  templates?: TemplatePackEntry[];
  tenantSlug: string;
  tenantRepo: TenantRepository;
  wikiRepo: WikiRepository;
  actor: string;
  fetchFn?: typeof fetch;
}

export interface InstallArtifactResult {
  ok: true;
  kind: string;
  tenant: string;
  designSystemCssBytes?: number;
  installedTemplates?: string[];
}

export function isDeclarativeWikiArtifact(kind: string): boolean {
  return DECLARATIVE_WIKI_KINDS.has(kind.trim().toLowerCase());
}

export async function fetchWikiCatalog(
  url = DEFAULT_WIKI_CATALOG_URL,
  opts: { etag?: string; fetchFn?: typeof fetch } = {}
): Promise<CatalogFetchResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.etag) headers["If-None-Match"] = opts.etag;

  const res = await fetchFn(url, { headers });
  const etag = res.headers.get("ETag") || res.headers.get("etag");

  if (res.status === 304) {
    return { notModified: true, etag: etag ?? opts.etag ?? null, revision: null, items: [] };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching wiki catalog from ${url}`);
  }

  const body = (await res.json()) as { revision?: string; items?: CatalogItem[] };
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const items = rawItems.filter(
    (item) =>
      (Array.isArray(item.targets) && item.targets.includes("wiki")) ||
      isDeclarativeWikiArtifact(String(item.kind || ""))
  );

  return {
    notModified: false,
    etag,
    revision: typeof body.revision === "string" ? body.revision : null,
    items,
  };
}

function normalizeTemplateTitle(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || /[\r\n#<>[\]|]/.test(trimmed)) {
    throw new Error(`Invalid template name: "${name}"`);
  }
  return trimmed.toLowerCase().startsWith("template:") ? trimmed : `Template:${trimmed}`;
}

export async function installDeclarativeArtifact(
  input: InstallArtifactInput
): Promise<InstallArtifactResult> {
  const kind = String(input.kind || "").trim().toLowerCase();
  if (!isDeclarativeWikiArtifact(kind)) {
    throw new Error(
      "Hosted wiki only supports declarative artifacts (design-system, paint, wiki-template-pack). For custom server code, export via atomic Git backup and self-host."
    );
  }

  if (kind === "design-system" || kind === "paint") {
    if (!input.designSystemUrl?.trim()) {
      throw new Error(`designSystemUrl is required for kind "${kind}"`);
    }
    const { css } = await fetchAndCompileDesignSystem(
      input.designSystemUrl.trim(),
      input.fetchFn ?? fetch
    );
    await input.tenantRepo.updateTenantDesignSystem(input.tenantSlug, css);
    return {
      ok: true,
      kind,
      tenant: input.tenantSlug,
      designSystemCssBytes: css.length,
    };
  }

  // wiki-template-pack
  const entries = Array.isArray(input.templates) ? input.templates : [];
  if (!entries.length) {
    throw new Error("templates array must be non-empty for kind \"wiki-template-pack\"");
  }
  const installedTemplates: string[] = [];
  for (const tpl of entries) {
    const title = normalizeTemplateTitle(String(tpl?.name || ""));
    const content = String(tpl?.content || "");
    if (!content.trim()) {
      throw new Error(`Template "${title}" content must be non-empty`);
    }
    await input.wikiRepo.savePage({
      title,
      content,
      contentModel: "wikitext",
      summary: tpl.summary?.trim() || "Installed declarative wiki template pack",
      authorName: input.actor,
      sourceKind: "agent",
    });
    installedTemplates.push(title);
  }

  return {
    ok: true,
    kind,
    tenant: input.tenantSlug,
    installedTemplates,
  };
}
