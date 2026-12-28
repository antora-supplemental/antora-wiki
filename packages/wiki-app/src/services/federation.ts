import { randomToken, sha256Hex } from "../auth/auth.js";
import type { DbAdapter } from "../db/adapter.js";
import type { WikiRepository } from "../db/repository.js";
import type { GraphRepository } from "./graph.js";
import type { AdminNotifier } from "./notifier.js";

export type PermissionlessCapability =
  | "uuid_map_crosslink"
  | "related_footer"
  | "public_feed_watch"
  | "public_search_cite"
  | "public_graph_ref";

export type ApprovalCapability =
  | "official_partner"
  | "private_manifest"
  | "trusted_transclusion"
  | "badge_trust"
  | "write_relay"
  | "priority_push";

export const PERMISSIONLESS_CAPABILITIES: Array<{ id: PermissionlessCapability; label: string; description: string }> = [
  { id: "uuid_map_crosslink", label: "UUID-map cross-linking", description: "Rename-safe [[prefix@uuid]] and [[prefix:Slug]] links with automatic drift tracking." },
  { id: "related_footer", label: "Related wiki footer listing", description: "Informal footer/directory listing with zero endorsement claim." },
  { id: "public_feed_watch", label: "Atom/RSS & public webhooks", description: "Subscribe to UUID-map, rename, deletion, and core-model change notifications." },
  { id: "public_search_cite", label: "Public citation & search index", description: "Read-only citation links and federated public search snippets." },
  { id: "public_graph_ref", label: "Public graph references", description: "Outbound read-only graph edges (documents, related_to, aliases)." },
];

export const APPROVAL_CAPABILITIES: Array<{ id: ApprovalCapability; label: string; description: string }> = [
  { id: "official_partner", label: "Official Partner badge", description: "Co-branded endorsement badge and reciprocal header/app-switcher slot." },
  { id: "private_manifest", label: "Private/team feed access", description: "Pairwise bearer token access to private/OIDC-gated UUID maps and feeds." },
  { id: "trusted_transclusion", label: "Trusted HTML transclusion", description: "Embed live remote HTML fragments inside local articles." },
  { id: "badge_trust", label: "Cross-wiki badge trust", description: "Honor remote contributor verification tiers (e.g., Official MS Employee)." },
  { id: "write_relay", label: "Write / PR relay", description: "Submit cross-wiki drafts, edits, or pull-request handoffs." },
  { id: "priority_push", label: "Priority push invalidation", description: "Guaranteed high-frequency cache invalidation pushes." },
];

export interface FederatedPeerRow {
  id: number;
  slug: string;
  display_name: string;
  base_url: string;
  prefix: string;
  status: "pending" | "active" | "revoked";
  shared_secret_hash: string;
  outbound_token: string;
  capabilities_json: string;
  last_synced_at: string | null;
  page_count: number;
  created_at: string;
  updated_at: string;
}

export interface PublicPeerView {
  id: number;
  slug: string;
  display_name: string;
  base_url: string;
  prefix: string;
  status: "pending" | "active" | "revoked";
  capabilities: string[];
  granted_scopes: string[];
  last_synced_at: string | null;
  page_count: number;
}

export interface FederationHandshakeRow {
  id: string;
  direction: "inbound" | "outbound";
  peer_url: string;
  peer_name: string;
  proposed_prefix: string;
  callback_url: string;
  challenge_nonce: string;
  requester_note: string;
  status: "pending" | "approved" | "rejected" | "expired";
  reviewed_by: string | null;
  reviewed_at: string | null;
  expires_at: string;
  created_at: string;
  requested_scopes?: string[];
  granted_scopes?: string[];
}

export interface FederationDescriptor {
  protocolVersion: "1.1";
  coreModelVersion: string;
  instanceName: string;
  baseUrl: string;
  interwikiPrefix: string;
  capabilities: string[];
  capabilityMatrix: {
    permissionless: typeof PERMISSIONLESS_CAPABILITIES;
    approvalRequired: typeof APPROVAL_CAPABILITIES;
  };
  publicEndpoints: {
    uuidMap: string;
    uuidMapChanges: string;
    atomFeed: string;
    rssFeed: string;
    pageAtomTemplate: string;
    webhookSubscribe: string;
    webhookUnsubscribe: string;
  };
  approvalEndpoints: {
    handshakeRequest: string;
    handshakeComplete: string;
    manifest: string;
  };
  endpoints: {
    handshakeRequest: string;
    handshakeComplete: string;
    manifest: string;
  };
}

export interface UuidMapEntry {
  uuid: string;
  slug: string;
  previousSlugs: string[];
  title: string;
  url: string;
  entityKind: string;
  nodeKey: string;
  isDeleted: boolean;
  updatedAt: string;
}

export interface UuidMapResponse {
  protocolVersion: "1.1";
  coreModelVersion: string;
  latestCursor: number;
  instance: { name: string; baseUrl: string };
  generatedAt: string;
  entries: UuidMapEntry[];
}

export interface EntityChangeEventRow {
  id: number;
  event_uuid: string;
  event_type: string;
  entity_uuid: string;
  slug: string;
  old_slug: string;
  title: string;
  summary: string;
  model_version: string;
  payload_json: string;
  created_at: string;
}

export interface FederationSubscriptionRow {
  id: number;
  slug: string;
  display_name: string;
  base_url: string;
  prefix: string;
  listing_kind: string;
  show_in_footer: number;
  capabilities_json: string;
  uuid_map_url: string;
  changes_url: string;
  feed_url: string;
  webhook_secret: string;
  webhook_registered: number;
  last_cursor: number;
  last_etag: string;
  remote_model_version: string;
  entry_count: number;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicSubscriptionView {
  id: number;
  slug: string;
  display_name: string;
  base_url: string;
  prefix: string;
  listing_kind: string;
  show_in_footer: boolean;
  capabilities: string[];
  webhook_registered: boolean;
  last_cursor: number;
  remote_model_version: string;
  entry_count: number;
  last_synced_at: string | null;
}

export interface FederationManifest {
  protocolVersion: "1.1";
  coreModelVersion: string;
  instance: { name: string; baseUrl: string };
  generatedAt: string;
  slugs: Array<{ uuid?: string; slug: string; previousSlugs?: string[]; title: string; url: string; entityKind?: string }>;
  nodes: Array<{ nodeKey: string; displayName: string; entityKind: string; entryPointTier: number }>;
}

const DEFAULT_WEBHOOK_TOPICS = ["uuid-map.changed", "page.renamed", "page.deleted", "page.created", "page.updated", "core_model.changed"];
const VALID_APPROVAL_SCOPES = new Set<string>(APPROVAL_CAPABILITIES.map((c) => c.id));

function normalizeBaseUrl(raw: string): string {
  const u = new URL(raw.trim());
  return u.origin + u.pathname.replace(/\/+$/, "");
}

function slugifyPrefix(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 24);
  if (!clean) throw new Error("Invalid interwiki prefix");
  return clean;
}

function safeJsonArray(raw: string | null | undefined, fallback: string[] = []): string[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeScopes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ["official_partner"];
  const filtered = raw.map(String).filter((s) => VALID_APPROVAL_SCOPES.has(s));
  return filtered.length ? Array.from(new Set(filtered)) : ["official_partner"];
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Web Crypto HMAC-SHA256 hex digest (works on Cloudflare Workers & Node 24). */
export async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return toHex(sig);
}

export async function verifyHmacSignature(secret: string, body: string, signatureHeader: string | null): Promise<boolean> {
  if (!secret || !signatureHeader) return false;
  const provided = signatureHeader.trim().replace(/^sha256=/i, "");
  const expected = await hmacSha256Hex(secret, body);
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}

function toPublicPeer(row: FederatedPeerRow, grantedScopes?: string[]): PublicPeerView {
  const caps = safeJsonArray(row.capabilities_json, []);
  return {
    id: row.id,
    slug: row.slug,
    display_name: row.display_name,
    base_url: row.base_url,
    prefix: row.prefix,
    status: row.status,
    capabilities: caps,
    granted_scopes: grantedScopes?.length ? grantedScopes : ["official_partner"],
    last_synced_at: row.last_synced_at,
    page_count: Number(row.page_count),
  };
}

function toPublicSubscription(row: FederationSubscriptionRow): PublicSubscriptionView {
  return {
    id: row.id,
    slug: row.slug,
    display_name: row.display_name,
    base_url: row.base_url,
    prefix: row.prefix,
    listing_kind: row.listing_kind,
    show_in_footer: Boolean(row.show_in_footer),
    capabilities: safeJsonArray(row.capabilities_json, ["uuid_map_crosslink", "public_feed_watch"]),
    webhook_registered: Boolean(row.webhook_registered),
    last_cursor: Number(row.last_cursor || 0),
    remote_model_version: row.remote_model_version || "",
    entry_count: Number(row.entry_count || 0),
    last_synced_at: row.last_synced_at,
  };
}

export class FederationService {
  constructor(
    private readonly db: DbAdapter,
    private readonly notifier?: AdminNotifier
  ) {}

  async getCoreModelVersion(): Promise<string> {
    const row = await this.db.first<{ value: string }>("SELECT value FROM wiki_settings WHERE key = 'core_model_version'");
    return row?.value || "1.0.0";
  }

  async ensurePageIdentity(pageId: number, initialPreviousSlugs: string[] = []): Promise<{ pageUuid: string; previousSlugs: string[] }> {
    const existing = await this.db.first<{ page_uuid: string; previous_slugs_json: string }>(
      "SELECT page_uuid, previous_slugs_json FROM page_identities WHERE page_id = ?",
      [pageId]
    );
    if (existing) {
      return { pageUuid: existing.page_uuid, previousSlugs: safeJsonArray(existing.previous_slugs_json, []) };
    }
    const pageUuid = crypto.randomUUID();
    const now = new Date().toISOString();
    await this.db.execute(
      `INSERT OR IGNORE INTO page_identities (page_id, page_uuid, previous_slugs_json, updated_at) VALUES (?, ?, ?, ?)`,
      [pageId, pageUuid, JSON.stringify(initialPreviousSlugs), now]
    );
    const reread = await this.db.first<{ page_uuid: string; previous_slugs_json: string }>(
      "SELECT page_uuid, previous_slugs_json FROM page_identities WHERE page_id = ?",
      [pageId]
    );
    return {
      pageUuid: reread?.page_uuid ?? pageUuid,
      previousSlugs: safeJsonArray(reread?.previous_slugs_json, initialPreviousSlugs),
    };
  }

  async recordPreviousSlug(pageId: number, oldSlug: string): Promise<{ pageUuid: string; previousSlugs: string[] }> {
    const ident = await this.ensurePageIdentity(pageId);
    const next = Array.from(new Set([...ident.previousSlugs, oldSlug]));
    await this.db.execute(
      "UPDATE page_identities SET previous_slugs_json = ?, updated_at = ? WHERE page_id = ?",
      [JSON.stringify(next), new Date().toISOString(), pageId]
    );
    return { pageUuid: ident.pageUuid, previousSlugs: next };
  }

  async recordChangeEvent(input: {
    eventType: string;
    entityUuid?: string;
    slug?: string;
    oldSlug?: string;
    title?: string;
    summary?: string;
    modelVersion?: string;
    payload?: Record<string, unknown>;
    fetchImpl?: typeof fetch;
    skipWebhookDispatch?: boolean;
  }): Promise<EntityChangeEventRow> {
    const eventUuid = crypto.randomUUID();
    const modelVersion = input.modelVersion ?? (await this.getCoreModelVersion());
    const now = new Date().toISOString();
    const ins = await this.db.execute(
      `INSERT INTO entity_change_events
       (event_uuid, event_type, entity_uuid, slug, old_slug, title, summary, model_version, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        eventUuid,
        input.eventType,
        input.entityUuid ?? "",
        input.slug ?? "",
        input.oldSlug ?? "",
        input.title ?? "",
        input.summary ?? "",
        modelVersion,
        JSON.stringify(input.payload ?? {}),
        now,
      ]
    );
    const row = await this.db.first<EntityChangeEventRow>("SELECT * FROM entity_change_events WHERE id = ?", [
      ins.lastInsertRowid,
    ]);
    if (!row) throw new Error("Failed to insert change event");
    if (!input.skipWebhookDispatch) {
      await this.dispatchWebhooksForEvent(row, input.fetchImpl).catch(() => {});
    }
    return row;
  }

  async listChangeEvents(opts: { since?: number; types?: string[]; entityUuid?: string; limit?: number } = {}): Promise<EntityChangeEventRow[]> {
    const conds: string[] = [];
    const params: unknown[] = [];
    if (opts.since !== undefined && Number.isFinite(opts.since) && opts.since > 0) {
      conds.push("id > ?");
      params.push(Math.floor(opts.since));
    }
    if (opts.entityUuid) {
      conds.push("entity_uuid = ?");
      params.push(opts.entityUuid);
    }
    if (opts.types && opts.types.length > 0) {
      const ph = opts.types.map(() => "?").join(",");
      conds.push(`event_type IN (${ph})`);
      params.push(...opts.types);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const order = opts.since !== undefined ? "ASC" : "DESC";
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 500));
    return this.db.query<EntityChangeEventRow>(
      `SELECT * FROM entity_change_events ${where} ORDER BY id ${order} LIMIT ?`,
      params
    );
  }

  async getLatestCursor(): Promise<number> {
    const row = await this.db.first<{ m: number | null }>("SELECT MAX(id) AS m FROM entity_change_events");
    return Number(row?.m ?? 0);
  }

  async bumpCoreModelVersion(input: {
    version: string;
    summary: string;
    fetchImpl?: typeof fetch;
  }): Promise<{ modelVersion: string; event: EntityChangeEventRow }> {
    const cleanVer = input.version.trim();
    if (!cleanVer) throw new Error("version is required");
    const now = new Date().toISOString();
    await this.db.execute(
      "INSERT INTO wiki_settings (key, value, updated_at) VALUES ('core_model_version', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      [cleanVer, now]
    );
    const event = await this.recordChangeEvent({
      eventType: "core_model.changed",
      title: `Core model updated to ${cleanVer}`,
      summary: input.summary || `Schema/core model version bumped to ${cleanVer}`,
      modelVersion: cleanVer,
      payload: { version: cleanVer },
      fetchImpl: input.fetchImpl,
    });
    return { modelVersion: cleanVer, event };
  }

  getWellKnownDescriptor(publicUrl: string, siteName: string, defaultPrefix?: string, coreModelVersion = "1.0.0"): FederationDescriptor {
    const base = normalizeBaseUrl(publicUrl);
    const derivedPrefix =
      defaultPrefix ||
      siteName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .slice(0, 12) ||
      "wiki";
    return {
      protocolVersion: "1.1",
      coreModelVersion,
      instanceName: siteName,
      baseUrl: base,
      interwikiPrefix: derivedPrefix,
      capabilities: ["uuid-map-v1", "delta-cursor", "atom-rss-feeds", "websub-webhooks", "one-way-subscriptions", "scoped-partnerships"],
      capabilityMatrix: {
        permissionless: PERMISSIONLESS_CAPABILITIES,
        approvalRequired: APPROVAL_CAPABILITIES,
      },
      publicEndpoints: {
        uuidMap: `${base}/api/v1/federation/uuid-map`,
        uuidMapChanges: `${base}/api/v1/federation/uuid-map/changes`,
        atomFeed: `${base}/feeds/uuid-map.atom`,
        rssFeed: `${base}/feeds/changes.rss`,
        pageAtomTemplate: `${base}/feeds/page/{uuid}.atom`,
        webhookSubscribe: `${base}/api/v1/federation/webhooks/subscribe`,
        webhookUnsubscribe: `${base}/api/v1/federation/webhooks/unsubscribe`,
      },
      approvalEndpoints: {
        handshakeRequest: `${base}/api/v1/federation/handshake/request`,
        handshakeComplete: `${base}/api/v1/federation/handshake/complete`,
        manifest: `${base}/api/v1/federation/manifest`,
      },
      endpoints: {
        handshakeRequest: `${base}/api/v1/federation/handshake/request`,
        handshakeComplete: `${base}/api/v1/federation/handshake/complete`,
        manifest: `${base}/api/v1/federation/manifest`,
      },
    };
  }

  async buildUuidMap(publicUrl: string, siteName: string): Promise<{ map: UuidMapResponse; etag: string }> {
    const base = normalizeBaseUrl(publicUrl);
    const [pages, modelVersion, latestCursor] = await Promise.all([
      this.db.query<{
        id: number;
        slug: string;
        full_title: string;
        is_deleted: number;
        is_redirect: number;
        namespace: number;
        updated_at: string;
        node_key: string | null;
        entity_kind: string | null;
      }>(
        `SELECT p.id, p.slug, p.full_title, p.is_deleted, p.is_redirect, p.namespace, p.updated_at,
                gn.node_key, gn.entity_kind
         FROM pages p
         LEFT JOIN graph_nodes gn ON gn.page_id = p.id
         WHERE p.namespace != 10
         ORDER BY p.id ASC`
      ),
      this.getCoreModelVersion(),
      this.getLatestCursor(),
    ]);

    const entries: UuidMapEntry[] = [];
    for (const p of pages) {
      if (p.is_redirect) continue;
      const ident = await this.ensurePageIdentity(p.id);
      entries.push({
        uuid: ident.pageUuid,
        slug: p.slug,
        previousSlugs: ident.previousSlugs,
        title: p.full_title,
        url: `${base}/wiki/${encodeURIComponent(p.slug)}`,
        entityKind: p.entity_kind || "page",
        nodeKey: p.node_key || "",
        isDeleted: Boolean(p.is_deleted),
        updatedAt: p.updated_at,
      });
    }

    const hashSource = JSON.stringify({
      coreModelVersion: modelVersion,
      latestCursor,
      entries: entries.map((e) => [e.uuid, e.slug, e.previousSlugs, e.isDeleted, e.updatedAt]),
    });
    const etag = `"${(await sha256Hex(hashSource)).slice(0, 24)}"`;

    return {
      map: {
        protocolVersion: "1.1",
        coreModelVersion: modelVersion,
        latestCursor,
        instance: { name: siteName, baseUrl: base },
        generatedAt: new Date().toISOString(),
        entries,
      },
      etag,
    };
  }

  // --- Permissionless Public WebSub-style Webhooks ---
  async subscribeWebhook(input: {
    callbackUrl: string;
    topics?: string[];
    secret?: string;
    fetchImpl?: typeof fetch;
    skipVerify?: boolean;
  }): Promise<{ id: number; callbackUrl: string; topics: string[]; status: string; secret: string }> {
    const cbUrl = new URL(input.callbackUrl.trim()).toString();
    const topics = Array.isArray(input.topics) && input.topics.length ? Array.from(new Set(input.topics.map(String))) : DEFAULT_WEBHOOK_TOPICS;
    const secret = input.secret?.trim() || `wh_${randomToken(18)}`;

    let status = "active";
    if (!input.skipVerify) {
      const challenge = randomToken(16);
      const verifyUrl = new URL(cbUrl);
      verifyUrl.searchParams.set("hub.mode", "subscribe");
      verifyUrl.searchParams.set("hub.challenge", challenge);
      verifyUrl.searchParams.set("hub.topic", topics.join(","));
      const fetchFn = input.fetchImpl ?? fetch;
      const res = await fetchFn(verifyUrl.toString(), { method: "GET", signal: AbortSignal.timeout(5000) });
      const echoed = (await res.text()).trim();
      if (!res.ok || echoed !== challenge) {
        throw new Error(`Webhook challenge verification failed (HTTP ${res.status})`);
      }
    }

    await this.db.execute(
      `INSERT INTO webhook_subscriptions (callback_url, topics_json, secret, status, consecutive_failures)
       VALUES (?, ?, ?, ?, 0)
       ON CONFLICT(callback_url) DO UPDATE SET
         topics_json = excluded.topics_json,
         secret = excluded.secret,
         status = excluded.status,
         consecutive_failures = 0`,
      [cbUrl, JSON.stringify(topics), secret, status]
    );
    const row = await this.db.first<{ id: number }>("SELECT id FROM webhook_subscriptions WHERE callback_url = ?", [cbUrl]);
    return { id: Number(row?.id ?? 0), callbackUrl: cbUrl, topics, status, secret };
  }

  async unsubscribeWebhook(callbackUrl: string): Promise<boolean> {
    const res = await this.db.execute("DELETE FROM webhook_subscriptions WHERE callback_url = ?", [callbackUrl.trim()]);
    return res.changes > 0;
  }

  async listWebhookSubscribers(): Promise<Array<{ id: number; callback_url: string; topics: string[]; status: string; consecutive_failures: number; last_delivered_at: string | null }>> {
    const rows = await this.db.query<{ id: number; callback_url: string; topics_json: string; status: string; consecutive_failures: number; last_delivered_at: string | null }>(
      "SELECT id, callback_url, topics_json, status, consecutive_failures, last_delivered_at FROM webhook_subscriptions ORDER BY id DESC"
    );
    return rows.map((r) => ({
      id: r.id,
      callback_url: r.callback_url,
      topics: safeJsonArray(r.topics_json, []),
      status: r.status,
      consecutive_failures: Number(r.consecutive_failures || 0),
      last_delivered_at: r.last_delivered_at,
    }));
  }

  async dispatchWebhooksForEvent(event: EntityChangeEventRow, fetchImpl: typeof fetch = fetch): Promise<{ delivered: number; failed: number }> {
    const subs = await this.db.query<{ id: number; callback_url: string; topics_json: string; secret: string; consecutive_failures: number }>(
      "SELECT id, callback_url, topics_json, secret, consecutive_failures FROM webhook_subscriptions WHERE status = 'active'"
    );
    if (!subs.length) return { delivered: 0, failed: 0 };

    const body = JSON.stringify({
      protocolVersion: "1.1",
      cursor: event.id,
      eventUuid: event.event_uuid,
      eventType: event.event_type,
      entityUuid: event.entity_uuid,
      slug: event.slug,
      oldSlug: event.old_slug,
      title: event.title,
      summary: event.summary,
      modelVersion: event.model_version,
      occurredAt: event.created_at,
    });

    let delivered = 0;
    let failed = 0;
    for (const sub of subs) {
      const topics = safeJsonArray(sub.topics_json, DEFAULT_WEBHOOK_TOPICS);
      const matches = topics.includes("*") || topics.includes(event.event_type) || (event.event_type.startsWith("page.") && topics.includes("uuid-map.changed"));
      if (!matches) continue;
      try {
        const sig = await hmacSha256Hex(sub.secret, body);
        const res = await fetchImpl(sub.callback_url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Wiki-Signature-256": `sha256=${sig}`,
            "X-Wiki-Event": event.event_type,
            "X-Wiki-Cursor": String(event.id),
          },
          body,
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          delivered++;
          await this.db.execute(
            "UPDATE webhook_subscriptions SET consecutive_failures = 0, last_delivered_cursor = ?, last_delivered_at = ? WHERE id = ?",
            [event.id, new Date().toISOString(), sub.id]
          );
        } else {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch {
        failed++;
        const nextFails = Number(sub.consecutive_failures || 0) + 1;
        await this.db.execute(
          "UPDATE webhook_subscriptions SET consecutive_failures = ?, status = ? WHERE id = ?",
          [nextFails, nextFails >= 5 ? "paused" : "active", sub.id]
        );
      }
    }
    return { delivered, failed };
  }

  // --- Layer 1: Permissionless One-Way Subscriptions (Subscriber Side) ---
  async listSubscriptions(footerOnly = false): Promise<PublicSubscriptionView[]> {
    const sql = footerOnly
      ? "SELECT * FROM federation_subscriptions WHERE show_in_footer = 1 ORDER BY display_name ASC"
      : "SELECT * FROM federation_subscriptions ORDER BY display_name ASC";
    const rows = await this.db.query<FederationSubscriptionRow>(sql);
    return rows.map(toPublicSubscription);
  }

  async createOneWaySubscription(input: {
    baseUrl: string;
    prefix: string;
    displayName?: string;
    listingKind?: string;
    showInFooter?: boolean;
    registerWebhook?: boolean;
    localPublicUrl?: string;
    fetchImpl?: typeof fetch;
    skipWebhookVerify?: boolean;
  }): Promise<{ subscription: PublicSubscriptionView; syncedCount: number; webhookRegistered: boolean }> {
    const fetchFn = input.fetchImpl ?? fetch;
    const base = normalizeBaseUrl(input.baseUrl);
    const prefix = slugifyPrefix(input.prefix);
    const now = new Date().toISOString();

    let displayName = input.displayName?.trim() || base;
    let uuidMapUrl = `${base}/api/v1/federation/uuid-map`;
    let changesUrl = `${base}/api/v1/federation/uuid-map/changes`;
    let feedUrl = `${base}/feeds/uuid-map.atom`;
    let webhookSubscribeUrl = `${base}/api/v1/federation/webhooks/subscribe`;
    let remoteModelVersion = "";

    const discRes = await fetchFn(`${base}/.well-known/wiki-federation.json`, { headers: { Accept: "application/json" } }).catch(() => null);
    if (discRes && discRes.ok) {
      const desc = (await discRes.json()) as Partial<FederationDescriptor>;
      displayName = input.displayName?.trim() || desc.instanceName || displayName;
      remoteModelVersion = desc.coreModelVersion || "";
      uuidMapUrl = desc.publicEndpoints?.uuidMap || uuidMapUrl;
      changesUrl = desc.publicEndpoints?.uuidMapChanges || changesUrl;
      feedUrl = desc.publicEndpoints?.atomFeed || feedUrl;
      webhookSubscribeUrl = desc.publicEndpoints?.webhookSubscribe || webhookSubscribeUrl;
    }

    const webhookSecret = `whsub_${randomToken(18)}`;
    await this.db.execute(
      `INSERT INTO federation_subscriptions
       (slug, display_name, base_url, prefix, listing_kind, show_in_footer, capabilities_json, uuid_map_url, changes_url, feed_url, webhook_secret, remote_model_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(base_url) DO UPDATE SET
         slug = excluded.slug,
         display_name = excluded.display_name,
         prefix = excluded.prefix,
         listing_kind = excluded.listing_kind,
         show_in_footer = excluded.show_in_footer,
         uuid_map_url = excluded.uuid_map_url,
         changes_url = excluded.changes_url,
         feed_url = excluded.feed_url,
         updated_at = excluded.updated_at`,
      [
        prefix,
        displayName,
        base,
        prefix,
        input.listingKind === "directory" ? "directory" : "related",
        input.showInFooter ? 1 : 0,
        JSON.stringify(["uuid_map_crosslink", "public_feed_watch", ...(input.showInFooter ? ["related_footer"] : [])]),
        uuidMapUrl,
        changesUrl,
        feedUrl,
        webhookSecret,
        remoteModelVersion,
        now,
        now,
      ]
    );

    const syncRes = await this.syncSubscription(prefix, fetchFn);

    let webhookRegistered = false;
    if (input.registerWebhook && input.localPublicUrl) {
      const subRow = await this.db.first<FederationSubscriptionRow>("SELECT * FROM federation_subscriptions WHERE slug = ?", [prefix]);
      if (subRow) {
        const callbackUrl = `${normalizeBaseUrl(input.localPublicUrl)}/api/v1/federation/webhooks/receive/${encodeURIComponent(prefix)}`;
        const whRes = await fetchFn(webhookSubscribeUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            callbackUrl,
            topics: DEFAULT_WEBHOOK_TOPICS,
            secret: subRow.webhook_secret,
            skipVerify: Boolean(input.skipWebhookVerify),
          }),
        }).catch(() => null);
        if (whRes && whRes.ok) {
          webhookRegistered = true;
          await this.db.execute("UPDATE federation_subscriptions SET webhook_registered = 1, updated_at = ? WHERE id = ?", [
            new Date().toISOString(),
            subRow.id,
          ]);
        }
      }
    }

    const finalRow = await this.db.first<FederationSubscriptionRow>("SELECT * FROM federation_subscriptions WHERE slug = ?", [prefix]);
    return {
      subscription: toPublicSubscription(finalRow!),
      syncedCount: syncRes.syncedCount,
      webhookRegistered,
    };
  }

  async syncSubscription(
    slug: string,
    fetchImpl: typeof fetch = fetch
  ): Promise<{ subscription: PublicSubscriptionView; syncedCount: number; notModified: boolean }> {
    const sub = await this.db.first<FederationSubscriptionRow>("SELECT * FROM federation_subscriptions WHERE slug = ?", [slug]);
    if (!sub) throw new Error(`Subscription "${slug}" not found`);

    // Try incremental delta if we already have a cursor
    if (sub.last_cursor > 0 && sub.changes_url) {
      const deltaRes = await fetchImpl(`${sub.changes_url}?since=${sub.last_cursor}`, {
        headers: { Accept: "application/json" },
      }).catch(() => null);
      if (deltaRes && deltaRes.ok) {
        const delta = (await deltaRes.json()) as { latestCursor: number; coreModelVersion?: string; events: EntityChangeEventRow[] };
        const now = new Date().toISOString();
        for (const ev of delta.events || []) {
          await this.applyIncomingEventToSub(sub, ev, now);
        }
        const countRow = await this.db.first<{ c: number }>(
          "SELECT COUNT(*) AS c FROM subscribed_uuid_cache WHERE subscription_id = ? AND is_deleted = 0",
          [sub.id]
        );
        await this.db.execute(
          `UPDATE federation_subscriptions SET last_cursor = ?, remote_model_version = COALESCE(NULLIF(?, ''), remote_model_version),
           entry_count = ?, last_synced_at = ?, updated_at = ? WHERE id = ?`,
          [Number(delta.latestCursor || sub.last_cursor), delta.coreModelVersion || "", Number(countRow?.c ?? 0), now, now, sub.id]
        );
        const updated = await this.db.first<FederationSubscriptionRow>("SELECT * FROM federation_subscriptions WHERE id = ?", [sub.id]);
        return { subscription: toPublicSubscription(updated!), syncedCount: (delta.events || []).length, notModified: false };
      }
    }

    // Full UUID-map fetch with ETag conditional request
    const headers: Record<string, string> = { Accept: "application/json" };
    if (sub.last_etag) headers["If-None-Match"] = sub.last_etag;
    const mapRes = await fetchImpl(sub.uuid_map_url || `${sub.base_url}/api/v1/federation/uuid-map`, { headers });
    if (mapRes.status === 304) {
      return { subscription: toPublicSubscription(sub), syncedCount: 0, notModified: true };
    }
    if (!mapRes.ok) {
      throw new Error(`UUID map fetch failed from ${sub.uuid_map_url} (HTTP ${mapRes.status})`);
    }
    const data = (await mapRes.json()) as UuidMapResponse;
    const etag = mapRes.headers.get("etag") || "";
    const now = new Date().toISOString();
    const stmts = [
      { sql: "DELETE FROM subscribed_uuid_cache WHERE subscription_id = ?", params: [sub.id] },
      ...(data.entries || []).map((e) => ({
        sql: `INSERT INTO subscribed_uuid_cache
              (subscription_id, remote_uuid, remote_slug, previous_slugs_json, remote_title, remote_url, entity_kind, is_deleted, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [sub.id, e.uuid, e.slug, JSON.stringify(e.previousSlugs || []), e.title, e.url, e.entityKind || "", e.isDeleted ? 1 : 0, e.updatedAt || now],
      })),
      {
        sql: `UPDATE federation_subscriptions SET last_cursor = ?, last_etag = ?, remote_model_version = ?, entry_count = ?, last_synced_at = ?, updated_at = ? WHERE id = ?`,
        params: [
          Number(data.latestCursor || 0),
          etag,
          data.coreModelVersion || "",
          (data.entries || []).filter((e) => !e.isDeleted).length,
          now,
          now,
          sub.id,
        ],
      },
    ];
    await this.db.batch(stmts);
    const updated = await this.db.first<FederationSubscriptionRow>("SELECT * FROM federation_subscriptions WHERE id = ?", [sub.id]);
    return { subscription: toPublicSubscription(updated!), syncedCount: (data.entries || []).length, notModified: false };
  }

  private async applyIncomingEventToSub(
    sub: FederationSubscriptionRow,
    ev: { event_type?: string; eventType?: string; entity_uuid?: string; entityUuid?: string; slug?: string; old_slug?: string; oldSlug?: string; title?: string; model_version?: string; modelVersion?: string; created_at?: string; occurredAt?: string },
    now: string
  ): Promise<void> {
    const eventType = ev.event_type || ev.eventType || "";
    const entityUuid = ev.entity_uuid || ev.entityUuid || "";
    const slug = ev.slug || "";
    const oldSlug = ev.old_slug || ev.oldSlug || "";
    const title = ev.title || slug.replace(/_/g, " ");
    const modelVersion = ev.model_version || ev.modelVersion || "";

    if (eventType === "core_model.changed" && modelVersion) {
      await this.db.execute("UPDATE federation_subscriptions SET remote_model_version = ?, updated_at = ? WHERE id = ?", [modelVersion, now, sub.id]);
      return;
    }
    if (!entityUuid) return;
    if (eventType === "page.deleted") {
      await this.db.execute("UPDATE subscribed_uuid_cache SET is_deleted = 1, updated_at = ? WHERE subscription_id = ? AND remote_uuid = ?", [now, sub.id, entityUuid]);
      return;
    }
    const existing = await this.db.first<{ previous_slugs_json: string }>(
      "SELECT previous_slugs_json FROM subscribed_uuid_cache WHERE subscription_id = ? AND remote_uuid = ?",
      [sub.id, entityUuid]
    );
    const prevSlugs = safeJsonArray(existing?.previous_slugs_json, []);
    if (oldSlug && !prevSlugs.includes(oldSlug)) prevSlugs.push(oldSlug);
    const remoteUrl = slug ? `${sub.base_url}/wiki/${encodeURIComponent(slug)}` : "";
    await this.db.execute(
      `INSERT INTO subscribed_uuid_cache
       (subscription_id, remote_uuid, remote_slug, previous_slugs_json, remote_title, remote_url, is_deleted, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT(subscription_id, remote_uuid) DO UPDATE SET
         remote_slug = excluded.remote_slug,
         previous_slugs_json = excluded.previous_slugs_json,
         remote_title = excluded.remote_title,
         remote_url = excluded.remote_url,
         is_deleted = 0,
         updated_at = excluded.updated_at`,
      [sub.id, entityUuid, slug, JSON.stringify(prevSlugs), title, remoteUrl, ev.created_at || ev.occurredAt || now]
    );
  }

  async receiveSubscriptionWebhook(slug: string, rawBody: string, signatureHeader: string | null): Promise<{ ok: boolean; eventType: string }> {
    const sub = await this.db.first<FederationSubscriptionRow>("SELECT * FROM federation_subscriptions WHERE slug = ?", [slug]);
    if (!sub) throw new Error("Subscription not found");
    const valid = await verifyHmacSignature(sub.webhook_secret, rawBody, signatureHeader);
    if (!valid) throw new Error("Invalid webhook HMAC signature");
    const payload = JSON.parse(rawBody) as any;
    const now = new Date().toISOString();
    await this.applyIncomingEventToSub(sub, payload, now);
    const cursor = Number(payload.cursor || 0);
    if (cursor > sub.last_cursor) {
      await this.db.execute("UPDATE federation_subscriptions SET last_cursor = ?, last_synced_at = ?, updated_at = ? WHERE id = ?", [cursor, now, now, sub.id]);
    }
    return { ok: true, eventType: String(payload.eventType || "") };
  }

  async deleteSubscription(slug: string): Promise<boolean> {
    const sub = await this.db.first<{ id: number }>("SELECT id FROM federation_subscriptions WHERE slug = ?", [slug]);
    if (!sub) return false;
    await this.db.batch([
      { sql: "DELETE FROM subscribed_uuid_cache WHERE subscription_id = ?", params: [sub.id] },
      { sql: "DELETE FROM federation_subscriptions WHERE id = ?", params: [sub.id] },
    ]);
    return true;
  }

  async resolveRemoteTarget(prefix: string, target: string): Promise<{
    found: boolean;
    source: "subscription" | "partner" | "none";
    resolvedBy: "uuid" | "slug" | "previous_slug" | "none";
    uuid?: string;
    slug?: string;
    remoteUrl: string;
    remoteTitle?: string;
    isDeleted?: boolean;
    drifted: boolean;
  }> {
    const normTarget = target.trim();
    // 1. Check Layer-1 permissionless one-way subscriptions first
    const sub = await this.db.first<FederationSubscriptionRow>(
      "SELECT * FROM federation_subscriptions WHERE lower(prefix) = lower(?)",
      [prefix]
    );
    if (sub) {
      const rows = await this.db.query<{
        remote_uuid: string;
        remote_slug: string;
        previous_slugs_json: string;
        remote_title: string;
        remote_url: string;
        is_deleted: number;
      }>("SELECT * FROM subscribed_uuid_cache WHERE subscription_id = ?", [sub.id]);
      const byUuid = rows.find((r) => r.remote_uuid.toLowerCase() === normTarget.toLowerCase());
      if (byUuid) {
        return {
          found: !byUuid.is_deleted,
          source: "subscription",
          resolvedBy: "uuid",
          uuid: byUuid.remote_uuid,
          slug: byUuid.remote_slug,
          remoteUrl: byUuid.remote_url,
          remoteTitle: byUuid.remote_title,
          isDeleted: Boolean(byUuid.is_deleted),
          drifted: Boolean(byUuid.is_deleted),
        };
      }
      const normSlug = normTarget.replace(/ /g, "_");
      const bySlug = rows.find((r) => r.remote_slug === normSlug || r.remote_title.toLowerCase() === normTarget.replace(/_/g, " ").toLowerCase());
      if (bySlug) {
        return {
          found: !bySlug.is_deleted,
          source: "subscription",
          resolvedBy: "slug",
          uuid: bySlug.remote_uuid,
          slug: bySlug.remote_slug,
          remoteUrl: bySlug.remote_url,
          remoteTitle: bySlug.remote_title,
          isDeleted: Boolean(bySlug.is_deleted),
          drifted: Boolean(bySlug.is_deleted),
        };
      }
      const byPrev = rows.find((r) => safeJsonArray(r.previous_slugs_json, []).includes(normSlug));
      if (byPrev) {
        return {
          found: !byPrev.is_deleted,
          source: "subscription",
          resolvedBy: "previous_slug",
          uuid: byPrev.remote_uuid,
          slug: byPrev.remote_slug,
          remoteUrl: byPrev.remote_url,
          remoteTitle: byPrev.remote_title,
          isDeleted: Boolean(byPrev.is_deleted),
          drifted: true,
        };
      }
      return {
        found: false,
        source: "subscription",
        resolvedBy: "none",
        remoteUrl: `${sub.base_url}/wiki/${encodeURIComponent(normSlug)}`,
        drifted: true,
      };
    }

    // 2. Fallback to Layer-2 approved peer slug cache
    const legacy = await this.resolveInterwikiLink(prefix, normTarget);
    return {
      found: legacy.found,
      source: legacy.peerStatus === "active" ? "partner" : "none",
      resolvedBy: legacy.found ? "slug" : "none",
      remoteUrl: legacy.remoteUrl,
      remoteTitle: legacy.remoteTitle,
      drifted: legacy.drifted,
    };
  }

  // --- Layer 2: Approval-Gated Mutual Partnerships & Trust Grants ---
  async listPeers(includeNonActive = false): Promise<PublicPeerView[]> {
    const sql = includeNonActive
      ? "SELECT * FROM federated_peers ORDER BY status ASC, display_name ASC"
      : "SELECT * FROM federated_peers WHERE status = 'active' ORDER BY display_name ASC";
    const rows = await this.db.query<FederatedPeerRow>(sql);
    const scopeRows = await this.db.query<{ peer_id: number; granted_scopes_json: string }>("SELECT * FROM peer_scopes");
    const scopeMap = new Map(scopeRows.map((s) => [s.peer_id, safeJsonArray(s.granted_scopes_json, ["official_partner"])]));
    return rows.map((r) => toPublicPeer(r, scopeMap.get(r.id)));
  }

  async listHandshakes(status?: string): Promise<FederationHandshakeRow[]> {
    const rows = status
      ? await this.db.query<FederationHandshakeRow>(
          "SELECT * FROM federation_handshakes WHERE status = ? ORDER BY created_at DESC",
          [status]
        )
      : await this.db.query<FederationHandshakeRow>(
          "SELECT * FROM federation_handshakes ORDER BY created_at DESC LIMIT 100"
        );
    const scopeRows = await this.db.query<{ handshake_id: string; requested_scopes_json: string; granted_scopes_json: string }>("SELECT * FROM handshake_scopes");
    const scopeMap = new Map(scopeRows.map((s) => [s.handshake_id, s]));
    return rows.map((r) => {
      const s = scopeMap.get(r.id);
      return {
        ...r,
        requested_scopes: s ? safeJsonArray(s.requested_scopes_json, ["official_partner"]) : ["official_partner"],
        granted_scopes: s ? safeJsonArray(s.granted_scopes_json, []) : [],
      };
    });
  }

  async receiveInboundHandshake(input: {
    handshakeId?: string;
    peerUrl: string;
    peerName: string;
    proposedPrefix: string;
    callbackUrl?: string;
    challengeNonce?: string;
    requesterNote?: string;
    requestedScopes?: string[];
    reviewUrlBase: string;
  }): Promise<FederationHandshakeRow> {
    const peerUrl = normalizeBaseUrl(input.peerUrl);
    const prefix = slugifyPrefix(input.proposedPrefix);
    const id = input.handshakeId?.trim() || `hs_${randomToken(12)}`;
    const nonce = input.challengeNonce?.trim() || randomToken(16);
    const callbackUrl = input.callbackUrl?.trim() || `${peerUrl}/api/v1/federation/handshake/complete`;
    const scopes = normalizeScopes(input.requestedScopes);
    const now = new Date();
    const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString();

    await this.db.batch([
      {
        sql: `INSERT INTO federation_handshakes
              (id, direction, peer_url, peer_name, proposed_prefix, callback_url, challenge_nonce, requester_note, status, expires_at, created_at)
              VALUES (?, 'inbound', ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                peer_name = excluded.peer_name,
                proposed_prefix = excluded.proposed_prefix,
                callback_url = excluded.callback_url,
                requester_note = excluded.requester_note,
                status = 'pending',
                expires_at = excluded.expires_at`,
        params: [id, peerUrl, input.peerName.trim() || peerUrl, prefix, callbackUrl, nonce, (input.requesterNote ?? "").slice(0, 500), expires, now.toISOString()],
      },
      {
        sql: `INSERT INTO handshake_scopes (handshake_id, requested_scopes_json, granted_scopes_json)
              VALUES (?, ?, '[]')
              ON CONFLICT(handshake_id) DO UPDATE SET requested_scopes_json = excluded.requested_scopes_json`,
        params: [id, JSON.stringify(scopes)],
      },
    ]);

    const row = await this.db.first<FederationHandshakeRow>("SELECT * FROM federation_handshakes WHERE id = ?", [id]);
    if (!row) throw new Error("Failed to store inbound handshake");

    if (this.notifier) {
      const reviewUrl = `${input.reviewUrlBase.replace(/\/$/, "")}?handshake=${encodeURIComponent(id)}`;
      await this.notifier.notify({
        kind: "federation.handshake_requested",
        title: `Partnership request from ${row.peer_name}`,
        body: `${row.peer_name} (${row.peer_url}) requested trust scopes [${scopes.join(", ")}] under prefix "${row.proposed_prefix}:".${row.requester_note ? ` Note: ${row.requester_note}` : ""} Sign in as admin to approve or reject.`,
        actionUrl: reviewUrl,
      });
    }

    return { ...row, requested_scopes: scopes, granted_scopes: [] };
  }

  async sendOutboundHandshake(input: {
    localPublicUrl: string;
    localSiteName: string;
    localPrefix: string;
    targetPeerUrl: string;
    proposedPrefixForTarget?: string;
    requestedScopes?: string[];
    note?: string;
    fetchImpl?: typeof fetch;
    skipDiscovery?: boolean;
  }): Promise<{ handshake: FederationHandshakeRow; remoteDescriptor?: FederationDescriptor }> {
    const fetchFn = input.fetchImpl ?? fetch;
    const localUrl = normalizeBaseUrl(input.localPublicUrl);
    const targetUrl = normalizeBaseUrl(input.targetPeerUrl);
    const id = `hs_${randomToken(12)}`;
    const nonce = randomToken(16);
    const scopes = normalizeScopes(input.requestedScopes);
    const now = new Date();
    const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString();

    let remoteDescriptor: FederationDescriptor | undefined;
    let peerName = targetUrl;
    let remotePrefix = input.proposedPrefixForTarget
      ? slugifyPrefix(input.proposedPrefixForTarget)
      : slugifyPrefix(new URL(targetUrl).hostname.split(".")[0] || "peer");
    let requestEndpoint = `${targetUrl}/api/v1/federation/handshake/request`;

    if (!input.skipDiscovery) {
      const discRes = await fetchFn(`${targetUrl}/.well-known/wiki-federation.json`, {
        headers: { Accept: "application/json" },
      });
      if (!discRes.ok) {
        throw new Error(`Peer discovery failed at ${targetUrl}/.well-known/wiki-federation.json (HTTP ${discRes.status})`);
      }
      remoteDescriptor = (await discRes.json()) as FederationDescriptor;
      peerName = remoteDescriptor.instanceName || peerName;
      if (!input.proposedPrefixForTarget && remoteDescriptor.interwikiPrefix) {
        remotePrefix = slugifyPrefix(remoteDescriptor.interwikiPrefix);
      }
      if (remoteDescriptor.approvalEndpoints?.handshakeRequest || remoteDescriptor.endpoints?.handshakeRequest) {
        requestEndpoint = remoteDescriptor.approvalEndpoints?.handshakeRequest || remoteDescriptor.endpoints!.handshakeRequest;
      }
    }

    await this.db.batch([
      {
        sql: `INSERT INTO federation_handshakes
              (id, direction, peer_url, peer_name, proposed_prefix, callback_url, challenge_nonce, requester_note, status, expires_at, created_at)
              VALUES (?, 'outbound', ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        params: [id, targetUrl, peerName, remotePrefix, `${localUrl}/api/v1/federation/handshake/complete`, nonce, (input.note ?? "").slice(0, 500), expires, now.toISOString()],
      },
      {
        sql: "INSERT INTO handshake_scopes (handshake_id, requested_scopes_json, granted_scopes_json) VALUES (?, ?, '[]')",
        params: [id, JSON.stringify(scopes)],
      },
    ]);

    const postRes = await fetchFn(requestEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handshakeId: id,
        peerUrl: localUrl,
        peerName: input.localSiteName,
        proposedPrefix: slugifyPrefix(input.localPrefix),
        callbackUrl: `${localUrl}/api/v1/federation/handshake/complete`,
        challengeNonce: nonce,
        requestedScopes: scopes,
        requesterNote: input.note ?? "",
      }),
    });
    if (!postRes.ok) {
      throw new Error(`Peer handshake request rejected (HTTP ${postRes.status})`);
    }

    const row = await this.db.first<FederationHandshakeRow>("SELECT * FROM federation_handshakes WHERE id = ?", [id]);
    if (!row) throw new Error("Failed to read outbound handshake");
    return { handshake: { ...row, requested_scopes: scopes, granted_scopes: [] }, remoteDescriptor };
  }

  async approveHandshake(input: {
    id: string;
    adminUser: string;
    localPublicUrl: string;
    localSiteName: string;
    localPrefix: string;
    grantedScopes?: string[];
    fetchImpl?: typeof fetch;
    skipCallback?: boolean;
  }): Promise<{ handshake: FederationHandshakeRow; peer: PublicPeerView; callbackStatus: string }> {
    const hs = await this.db.first<FederationHandshakeRow>("SELECT * FROM federation_handshakes WHERE id = ?", [input.id]);
    if (!hs) throw new Error("Handshake not found");
    if (hs.status !== "pending") throw new Error(`Handshake is already ${hs.status}`);

    const reqScopesRow = await this.db.first<{ requested_scopes_json: string }>(
      "SELECT requested_scopes_json FROM handshake_scopes WHERE handshake_id = ?",
      [hs.id]
    );
    const requestedScopes = safeJsonArray(reqScopesRow?.requested_scopes_json, ["official_partner"]);
    const grantedScopes = input.grantedScopes?.length ? normalizeScopes(input.grantedScopes) : requestedScopes;

    const rawSharedToken = `wf_${randomToken(24)}`;
    const tokenHash = await sha256Hex(rawSharedToken);
    const now = new Date().toISOString();
    const slug = slugifyPrefix(hs.proposed_prefix);

    await this.db.batch([
      {
        sql: `UPDATE federation_handshakes SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ?`,
        params: [input.adminUser, now, hs.id],
      },
      {
        sql: `INSERT INTO handshake_scopes (handshake_id, requested_scopes_json, granted_scopes_json)
              VALUES (?, ?, ?)
              ON CONFLICT(handshake_id) DO UPDATE SET granted_scopes_json = excluded.granted_scopes_json`,
        params: [hs.id, JSON.stringify(requestedScopes), JSON.stringify(grantedScopes)],
      },
      {
        sql: `INSERT INTO federated_peers
              (slug, display_name, base_url, prefix, status, shared_secret_hash, outbound_token, capabilities_json, updated_at)
              VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)
              ON CONFLICT(base_url) DO UPDATE SET
                slug = excluded.slug,
                display_name = excluded.display_name,
                prefix = excluded.prefix,
                status = 'active',
                shared_secret_hash = excluded.shared_secret_hash,
                outbound_token = excluded.outbound_token,
                updated_at = excluded.updated_at`,
        params: [slug, hs.peer_name, hs.peer_url, slug, tokenHash, rawSharedToken, JSON.stringify(["manifest-v1", "interwiki-links"]), now],
      },
    ]);

    const peerRow = await this.db.first<FederatedPeerRow>("SELECT * FROM federated_peers WHERE base_url = ?", [hs.peer_url]);
    if (peerRow) {
      await this.db.execute(
        `INSERT INTO peer_scopes (peer_id, granted_scopes_json) VALUES (?, ?)
         ON CONFLICT(peer_id) DO UPDATE SET granted_scopes_json = excluded.granted_scopes_json`,
        [peerRow.id, JSON.stringify(grantedScopes)]
      );
    }

    let callbackStatus = "skipped";
    if (!input.skipCallback && hs.callback_url) {
      const fetchFn = input.fetchImpl ?? fetch;
      const res = await fetchFn(hs.callback_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handshakeId: hs.id,
          challengeNonce: hs.challenge_nonce,
          peerUrl: normalizeBaseUrl(input.localPublicUrl),
          peerName: input.localSiteName,
          peerPrefix: slugifyPrefix(input.localPrefix),
          grantedScopes,
          token: rawSharedToken,
        }),
      });
      callbackStatus = res.ok ? "delivered" : `failed:${res.status}`;
    }

    const updatedHs = await this.db.first<FederationHandshakeRow>("SELECT * FROM federation_handshakes WHERE id = ?", [hs.id]);
    if (!updatedHs || !peerRow) throw new Error("Failed to load approved peer");
    return {
      handshake: { ...updatedHs, requested_scopes: requestedScopes, granted_scopes: grantedScopes },
      peer: toPublicPeer(peerRow, grantedScopes),
      callbackStatus,
    };
  }

  async completeOutboundHandshake(input: {
    handshakeId: string;
    challengeNonce: string;
    peerUrl: string;
    peerName: string;
    peerPrefix: string;
    grantedScopes?: string[];
    token: string;
  }): Promise<PublicPeerView> {
    const hs = await this.db.first<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes WHERE id = ? AND direction = 'outbound'",
      [input.handshakeId]
    );
    if (!hs || hs.status !== "pending") throw new Error("Matching pending outbound handshake not found");
    if (hs.challenge_nonce !== input.challengeNonce) throw new Error("Handshake challenge nonce mismatch");

    const reqRow = await this.db.first<{ requested_scopes_json: string }>(
      "SELECT requested_scopes_json FROM handshake_scopes WHERE handshake_id = ?",
      [hs.id]
    );
    const grantedScopes = input.grantedScopes?.length
      ? normalizeScopes(input.grantedScopes)
      : safeJsonArray(reqRow?.requested_scopes_json, ["official_partner"]);

    const tokenHash = await sha256Hex(input.token);
    const now = new Date().toISOString();
    const prefix = slugifyPrefix(hs.proposed_prefix || input.peerPrefix);
    const peerUrl = normalizeBaseUrl(input.peerUrl || hs.peer_url);

    await this.db.batch([
      {
        sql: `UPDATE federation_handshakes SET status = 'approved', reviewed_by = 'remote-admin', reviewed_at = ? WHERE id = ?`,
        params: [now, hs.id],
      },
      {
        sql: `INSERT INTO handshake_scopes (handshake_id, requested_scopes_json, granted_scopes_json)
              VALUES (?, ?, ?)
              ON CONFLICT(handshake_id) DO UPDATE SET granted_scopes_json = excluded.granted_scopes_json`,
        params: [hs.id, JSON.stringify(grantedScopes), JSON.stringify(grantedScopes)],
      },
      {
        sql: `INSERT INTO federated_peers
              (slug, display_name, base_url, prefix, status, shared_secret_hash, outbound_token, capabilities_json, updated_at)
              VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)
              ON CONFLICT(base_url) DO UPDATE SET
                display_name = excluded.display_name,
                prefix = excluded.prefix,
                status = 'active',
                shared_secret_hash = excluded.shared_secret_hash,
                outbound_token = excluded.outbound_token,
                updated_at = excluded.updated_at`,
        params: [prefix, input.peerName || hs.peer_name, peerUrl, prefix, tokenHash, input.token, JSON.stringify(["manifest-v1", "interwiki-links"]), now],
      },
    ]);

    const peer = await this.db.first<FederatedPeerRow>("SELECT * FROM federated_peers WHERE base_url = ?", [peerUrl]);
    if (!peer) throw new Error("Failed to activate outbound peer");
    await this.db.execute(
      `INSERT INTO peer_scopes (peer_id, granted_scopes_json) VALUES (?, ?)
       ON CONFLICT(peer_id) DO UPDATE SET granted_scopes_json = excluded.granted_scopes_json`,
      [peer.id, JSON.stringify(grantedScopes)]
    );
    return toPublicPeer(peer, grantedScopes);
  }

  async rejectHandshake(id: string, adminUser: string): Promise<FederationHandshakeRow | null> {
    await this.db.execute(
      "UPDATE federation_handshakes SET status = 'rejected', reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'",
      [adminUser, new Date().toISOString(), id]
    );
    return this.db.first<FederationHandshakeRow>("SELECT * FROM federation_handshakes WHERE id = ?", [id]);
  }

  async revokePeer(slug: string): Promise<boolean> {
    const res = await this.db.execute(
      "UPDATE federated_peers SET status = 'revoked', shared_secret_hash = '', outbound_token = '', updated_at = ? WHERE slug = ?",
      [new Date().toISOString(), slug]
    );
    return res.changes > 0;
  }

  async verifyPeerToken(rawToken: string): Promise<FederatedPeerRow | null> {
    if (!rawToken) return null;
    const hash = await sha256Hex(rawToken);
    return this.db.first<FederatedPeerRow>(
      "SELECT * FROM federated_peers WHERE shared_secret_hash = ? AND status = 'active'",
      [hash]
    );
  }

  async buildLocalManifest(
    repo: WikiRepository,
    graphRepo: GraphRepository,
    publicUrl: string,
    siteName: string
  ): Promise<FederationManifest> {
    const base = normalizeBaseUrl(publicUrl);
    const [pages, nodes, coreModelVersion] = await Promise.all([
      repo.getAllPages({ limit: 1000 }),
      graphRepo.listNodes({ limit: 1000 }),
      this.getCoreModelVersion(),
    ]);
    const slugs = [];
    for (const p of pages) {
      if (p.is_redirect || p.namespace === 10) continue;
      const ident = await this.ensurePageIdentity(p.id);
      slugs.push({
        uuid: ident.pageUuid,
        slug: p.slug,
        previousSlugs: ident.previousSlugs,
        title: p.full_title,
        url: `${base}/wiki/${encodeURIComponent(p.slug)}`,
      });
    }
    return {
      protocolVersion: "1.1",
      coreModelVersion,
      instance: { name: siteName, baseUrl: base },
      generatedAt: new Date().toISOString(),
      slugs,
      nodes: nodes.map((n) => ({
        nodeKey: n.node_key,
        displayName: n.display_name,
        entityKind: n.entity_kind,
        entryPointTier: n.entry_point_tier,
      })),
    };
  }

  async syncPeerManifest(
    peerSlug: string,
    fetchImpl: typeof fetch = fetch
  ): Promise<{ peer: PublicPeerView; syncedCount: number }> {
    const peer = await this.db.first<FederatedPeerRow>(
      "SELECT * FROM federated_peers WHERE slug = ? AND status = 'active'",
      [peerSlug]
    );
    if (!peer) throw new Error(`Active peer "${peerSlug}" not found`);

    const headers: Record<string, string> = { Accept: "application/json" };
    if (peer.outbound_token) headers.Authorization = `Bearer ${peer.outbound_token}`;
    const res = await fetchImpl(`${peer.base_url}/api/v1/federation/manifest`, { headers });
    if (!res.ok) throw new Error(`Failed to fetch manifest from ${peer.base_url} (HTTP ${res.status})`);
    const manifest = (await res.json()) as FederationManifest;
    const now = new Date().toISOString();

    await this.db.batch([
      { sql: "DELETE FROM federated_slug_cache WHERE peer_id = ?", params: [peer.id] },
      ...manifest.slugs.map((s) => ({
        sql: `INSERT INTO federated_slug_cache (peer_id, remote_slug, remote_title, remote_url, entity_kind, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        params: [peer.id, s.slug, s.title, s.url, s.entityKind ?? "", now],
      })),
      {
        sql: "UPDATE federated_peers SET last_synced_at = ?, page_count = ?, updated_at = ? WHERE id = ?",
        params: [now, manifest.slugs.length, now, peer.id],
      },
    ]);
    const updated = await this.db.first<FederatedPeerRow>("SELECT * FROM federated_peers WHERE id = ?", [peer.id]);
    const sRow = await this.db.first<{ granted_scopes_json: string }>("SELECT granted_scopes_json FROM peer_scopes WHERE peer_id = ?", [peer.id]);
    return { peer: toPublicPeer(updated!, safeJsonArray(sRow?.granted_scopes_json, ["official_partner"])), syncedCount: manifest.slugs.length };
  }

  async resolveInterwikiLink(prefix: string, slug: string): Promise<{
    found: boolean;
    peerStatus: string;
    remoteUrl: string;
    remoteTitle?: string;
    drifted: boolean;
  }> {
    const peer = await this.db.first<FederatedPeerRow>(
      "SELECT * FROM federated_peers WHERE lower(prefix) = lower(?)",
      [prefix]
    );
    if (!peer || peer.status !== "active") {
      return { found: false, peerStatus: peer?.status ?? "unknown", remoteUrl: "", drifted: true };
    }
    const normSlug = slug.replace(/ /g, "_");
    const cached = await this.db.first<{ remote_slug: string; remote_title: string; remote_url: string }>(
      "SELECT remote_slug, remote_title, remote_url FROM federated_slug_cache WHERE peer_id = ? AND (remote_slug = ? OR lower(remote_title) = lower(?))",
      [peer.id, normSlug, slug.replace(/_/g, " ")]
    );
    if (!cached) {
      return {
        found: false,
        peerStatus: "active",
        remoteUrl: `${peer.base_url}/wiki/${encodeURIComponent(normSlug)}`,
        drifted: true,
      };
    }
    return {
      found: true,
      peerStatus: "active",
      remoteUrl: cached.remote_url,
      remoteTitle: cached.remote_title,
      drifted: false,
    };
  }

  async listCachedSlugs(peerSlug?: string, limit = 100): Promise<
    Array<{ prefix: string; remote_slug: string; remote_title: string; remote_url: string; updated_at: string }>
  > {
    if (peerSlug) {
      return this.db.query(
        `SELECT p.prefix, c.remote_slug, c.remote_title, c.remote_url, c.updated_at
         FROM federated_slug_cache c JOIN federated_peers p ON p.id = c.peer_id
         WHERE p.slug = ? ORDER BY c.remote_title ASC LIMIT ?`,
        [peerSlug, Math.min(limit, 500)]
      );
    }
    return this.db.query(
      `SELECT p.prefix, c.remote_slug, c.remote_title, c.remote_url, c.updated_at
       FROM federated_slug_cache c JOIN federated_peers p ON p.id = c.peer_id
       WHERE p.status = 'active' ORDER BY p.prefix ASC, c.remote_title ASC LIMIT ?`,
      [Math.min(limit, 500)]
    );
  }
}
