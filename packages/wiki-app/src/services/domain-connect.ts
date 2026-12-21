export interface DomainConnectDiscovery {
  supported: boolean;
  apexDomain: string;
  discoveryHost?: string;
  urlSyncUX?: string;
  urlAsyncUX?: string;
  providerName?: string;
  reason?: string;
}

export interface OnboardingPlan {
  domain: string;
  subdomain: string;
  hostname: string;
  routingMode: "subdomain" | "subpath" | "path_prefix";
  targetHost: string;
  verifyToken: string;
  tier1_domain_connect: {
    available: boolean;
    providerName?: string;
    applyUrl?: string;
    templateId: string;
    reason?: string;
  };
  tier2_provider_api: {
    provider: string;
    description: string;
    endpointHint: string;
  };
  tier3_manual_dns: {
    records: Array<{ type: string; host: string; value: string; ttl: number }>;
  };
  subpath_edge_router?: {
    protocolStatus: string;
    workerSnippet: string;
    note: string;
  };
}

export const DOMAIN_CONNECT_PROVIDER_ID = "devcentr.org";
export const DOMAIN_CONNECT_SERVICE_ID = "antora-wiki";

export function extractApexDomain(hostname: string): string {
  const clean = hostname.trim().toLowerCase().replace(/\.$/, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join(".");
}

export async function discoverDomainConnect(
  domain: string,
  fetchFn: typeof fetch = fetch
): Promise<DomainConnectDiscovery> {
  const apexDomain = extractApexDomain(domain);
  try {
    const dohUrl = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(`_domainconnect.${apexDomain}`)}&type=TXT`;
    const res = await fetchFn(dohUrl, {
      headers: { Accept: "application/dns-json" },
    });
    if (!res.ok) {
      return { supported: false, apexDomain, reason: `DoH lookup returned HTTP ${res.status}` };
    }
    const json = (await res.json()) as { Answer?: Array<{ type?: number; data?: string }> };
    const txtAnswer = (json.Answer || []).find((a) => a.type === 16 && a.data);
    if (!txtAnswer?.data) {
      return { supported: false, apexDomain, reason: "No _domainconnect TXT record found" };
    }
    const discoveryHost = txtAnswer.data.replace(/^"|"$/g, "").trim();
    if (!discoveryHost || !/^[a-z0-9.-]+$/i.test(discoveryHost)) {
      return { supported: false, apexDomain, reason: `Invalid discovery host: ${discoveryHost}` };
    }
    const settingsRes = await fetchFn(
      `https://${discoveryHost}/v2/${encodeURIComponent(apexDomain)}/settings`,
      { headers: { Accept: "application/json" } }
    );
    if (!settingsRes.ok) {
      return {
        supported: false,
        apexDomain,
        discoveryHost,
        reason: `Provider settings endpoint returned HTTP ${settingsRes.status}`,
      };
    }
    const settings = (await settingsRes.json()) as {
      urlSyncUX?: string;
      urlAsyncUX?: string;
      providerName?: string;
    };
    return {
      supported: Boolean(settings.urlSyncUX),
      apexDomain,
      discoveryHost,
      urlSyncUX: settings.urlSyncUX,
      urlAsyncUX: settings.urlAsyncUX,
      providerName: settings.providerName,
    };
  } catch (err) {
    return {
      supported: false,
      apexDomain,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

export function buildDomainConnectApplyUrl(opts: {
  urlSyncUX: string;
  domain: string;
  host: string;
  target: string;
  verifyToken: string;
  redirectUri?: string;
}): string {
  const base = opts.urlSyncUX.replace(/\/$/, "");
  const path = `${base}/v2/domainTemplates/providers/${DOMAIN_CONNECT_PROVIDER_ID}/services/${DOMAIN_CONNECT_SERVICE_ID}/apply`;
  const params = new URLSearchParams({
    domain: opts.domain,
    host: opts.host,
    target: opts.target,
    verify_token: opts.verifyToken,
  });
  if (opts.redirectUri) params.set("redirect_uri", opts.redirectUri);
  return `${path}?${params.toString()}`;
}

export function buildOnboardingPlan(opts: {
  domain: string;
  subdomain?: string;
  routingMode: "subdomain" | "subpath" | "path_prefix";
  tenantSlug: string;
  basePath?: string;
  targetHost: string;
  verifyToken: string;
  discovery: DomainConnectDiscovery;
  redirectUri?: string;
}): OnboardingPlan {
  const apex = extractApexDomain(opts.domain);
  const sub = (opts.subdomain || "wiki").trim().toLowerCase().replace(/^\.+|\.+$/g, "") || "wiki";
  const hostname = opts.routingMode === "subdomain" ? `${sub}.${apex}` : opts.domain.toLowerCase();
  const basePath = opts.basePath || (opts.routingMode === "subpath" ? "/wiki" : `/o/${opts.tenantSlug}`);

  const applyUrl =
    opts.discovery.supported && opts.discovery.urlSyncUX
      ? buildDomainConnectApplyUrl({
          urlSyncUX: opts.discovery.urlSyncUX,
          domain: apex,
          host: sub,
          target: opts.targetHost,
          verifyToken: opts.verifyToken,
          redirectUri: opts.redirectUri,
        })
      : undefined;

  const plan: OnboardingPlan = {
    domain: apex,
    subdomain: sub,
    hostname,
    routingMode: opts.routingMode,
    targetHost: opts.targetHost,
    verifyToken: opts.verifyToken,
    tier1_domain_connect: {
      available: Boolean(applyUrl),
      providerName: opts.discovery.providerName,
      applyUrl,
      templateId: `${DOMAIN_CONNECT_PROVIDER_ID}.${DOMAIN_CONNECT_SERVICE_ID}`,
      reason: applyUrl ? undefined : opts.discovery.reason || "DNS provider does not advertise Domain Connect",
    },
    tier2_provider_api: {
      provider: "Cloudflare for SaaS",
      description:
        "Register the hostname as a Cloudflare Custom Hostname pointing to the shared wiki fallback origin for automated TLS issuance.",
      endpointHint: "POST /client/v4/zones/{zone_id}/custom_hostnames",
    },
    tier3_manual_dns: {
      records: [
        { type: "CNAME", host: sub, value: opts.targetHost, ttl: 1800 },
        { type: "TXT", host: `_wiki-verify.${sub}`, value: opts.verifyToken, ttl: 1800 },
      ],
    },
  };

  if (opts.routingMode === "subpath") {
    plan.subpath_edge_router = {
      protocolStatus: "no-cross-provider-standard",
      note: "Domain Connect covers subdomain DNS only. No open cross-provider protocol exists for user-consented HTTP subpath reverse-proxy routing across Cloudflare, Vercel, Netlify, and Fastly.",
      workerSnippet: [
        `// Cloudflare Worker route: ${opts.domain}${basePath}/*`,
        `export default {`,
        `  async fetch(request) {`,
        `    const src = new URL(request.url);`,
        `    const upstream = new URL(\`https://${opts.targetHost}\${src.pathname.slice(${JSON.stringify(basePath)}.length) || "/"}\${src.search}\`);`,
        `    const headers = new Headers(request.headers);`,
        `    headers.set("X-Wiki-Tenant", ${JSON.stringify(opts.tenantSlug)});`,
        `    headers.set("X-Forwarded-Prefix", ${JSON.stringify(basePath)});`,
        `    return fetch(new Request(upstream, { method: request.method, headers, body: request.body, redirect: "manual" }));`,
        `  },`,
        `};`,
      ].join("\n"),
    };
  }

  return plan;
}
