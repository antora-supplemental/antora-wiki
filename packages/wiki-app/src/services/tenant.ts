import type { DbAdapter } from "../db/adapter.js";

export type TenantVisibility = "public" | "private";
export type TenantRoutingMode = "subdomain" | "subpath" | "path_prefix";

export interface TenantRecord {
  id: string;
  slug: string;
  display_name: string;
  owner_org: string;
  visibility: TenantVisibility;
  routing_mode: TenantRoutingMode;
  custom_hostname: string | null;
  base_path: string;
  docs_url: string;
  design_system_url: string;
  design_system_css_cache: string;
  design_system_fetched_at: string | null;
  dns_provider: string;
  dns_status: string;
  dns_verification_token: string;
  created_at: string;
  updated_at: string;
}

export interface RegisterTenantInput {
  slug: string;
  display_name: string;
  owner_org?: string;
  visibility?: TenantVisibility;
  routing_mode?: TenantRoutingMode;
  custom_hostname?: string | null;
  base_path?: string;
  docs_url?: string;
  design_system_url?: string;
  dns_provider?: string;
}

export class TenantRepository {
  constructor(private db: DbAdapter) {}

  async ensureDefaultTenant(): Promise<TenantRecord> {
    await this.db.execute(
      `INSERT OR IGNORE INTO tenants (id, slug, display_name, visibility, routing_mode, dns_status)
       VALUES ('default', 'default', 'Default Wiki', 'public', 'subdomain', 'active')`
    );
    const row = await this.getTenantBySlug("default");
    if (!row) throw new Error("Failed to ensure default tenant");
    return row;
  }

  async listTenants(includePrivate = false): Promise<TenantRecord[]> {
    if (includePrivate) {
      return this.db.query<TenantRecord>("SELECT * FROM tenants ORDER BY slug ASC");
    }
    return this.db.query<TenantRecord>(
      "SELECT * FROM tenants WHERE visibility = 'public' ORDER BY slug ASC"
    );
  }

  async getTenantBySlug(slug: string): Promise<TenantRecord | null> {
    return this.db.first<TenantRecord>("SELECT * FROM tenants WHERE slug = ?", [slug.toLowerCase()]);
  }

  async getTenantByHostname(hostname: string): Promise<TenantRecord | null> {
    const clean = hostname.split(":")[0].trim().toLowerCase();
    return this.db.first<TenantRecord>(
      "SELECT * FROM tenants WHERE LOWER(custom_hostname) = ?",
      [clean]
    );
  }

  async registerTenant(input: RegisterTenantInput): Promise<TenantRecord> {
    const slug = input.slug.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug)) {
      throw new Error("Tenant slug must be 2-49 lowercase letters, digits, or hyphens");
    }
    const visibility: TenantVisibility = input.visibility === "private" ? "private" : "public";
    const routingMode: TenantRoutingMode =
      input.routing_mode === "subpath" || input.routing_mode === "path_prefix"
        ? input.routing_mode
        : "subdomain";
    const hostname = input.custom_hostname ? input.custom_hostname.trim().toLowerCase() : null;
    const basePath = (input.base_path || (routingMode === "subpath" ? "/wiki" : "")).replace(/\/+$/, "");
    const verifyToken = `antora-wiki-verify=${crypto.randomUUID().replace(/-/g, "")}`;
    const id = `t_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    await this.db.execute(
      `INSERT INTO tenants (
         id, slug, display_name, owner_org, visibility, routing_mode,
         custom_hostname, base_path, docs_url, design_system_url,
         dns_provider, dns_status, dns_verification_token
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        id,
        slug,
        input.display_name.trim(),
        (input.owner_org || "").trim(),
        visibility,
        routingMode,
        hostname,
        basePath,
        (input.docs_url || "").trim(),
        (input.design_system_url || "").trim(),
        (input.dns_provider || "").trim(),
        verifyToken,
      ]
    );
    const created = await this.getTenantBySlug(slug);
    if (!created) throw new Error("Failed to read registered tenant");
    return created;
  }

  async updateTenantDesignSystem(slug: string, cssCache: string): Promise<void> {
    await this.db.execute(
      `UPDATE tenants
       SET design_system_css_cache = ?,
           design_system_fetched_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE slug = ?`,
      [cssCache, slug.toLowerCase()]
    );
  }

  async updateTenantDnsStatus(slug: string, status: string, provider?: string): Promise<void> {
    await this.db.execute(
      `UPDATE tenants
       SET dns_status = ?,
           dns_provider = COALESCE(?, dns_provider),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE slug = ?`,
      [status, provider ?? null, slug.toLowerCase()]
    );
  }
}

export async function resolveTenantFromRequest(
  req: Request,
  tenantRepo: TenantRepository
): Promise<{ tenant: TenantRecord; basePath: string; matchedBy: string }> {
  const headerTenant = req.headers.get("x-wiki-tenant")?.trim().toLowerCase();
  const forwardedPrefix = req.headers.get("x-forwarded-prefix")?.trim().replace(/\/+$/, "") || "";

  if (headerTenant) {
    const found = await tenantRepo.getTenantBySlug(headerTenant);
    if (found) {
      return {
        tenant: found,
        basePath: forwardedPrefix || found.base_path,
        matchedBy: "x-wiki-tenant",
      };
    }
  }

  const url = new URL(req.url);
  const hostHeader = req.headers.get("host") || url.host;
  const byHost = await tenantRepo.getTenantByHostname(hostHeader);
  if (byHost) {
    return {
      tenant: byHost,
      basePath: forwardedPrefix || byHost.base_path,
      matchedBy: "host",
    };
  }

  const prefixMatch = url.pathname.match(/^\/o\/([a-z0-9][a-z0-9-]{1,48})(?:\/|$)/i);
  if (prefixMatch) {
    const byPrefix = await tenantRepo.getTenantBySlug(prefixMatch[1]);
    if (byPrefix) {
      return {
        tenant: byPrefix,
        basePath: forwardedPrefix || `/o/${byPrefix.slug}`,
        matchedBy: "path_prefix",
      };
    }
  }

  const def = await tenantRepo.ensureDefaultTenant();
  return { tenant: def, basePath: forwardedPrefix || def.base_path, matchedBy: "default" };
}
