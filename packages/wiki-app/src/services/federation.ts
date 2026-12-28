import { randomToken, sha256Hex } from "../auth/auth.js";
import type { DbAdapter } from "../db/adapter.js";
import type { WikiRepository } from "../db/repository.js";
import type { GraphRepository } from "./graph.js";
import type { AdminNotifier } from "./notifier.js";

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
}

export interface FederationDescriptor {
  protocolVersion: "1.0";
  instanceName: string;
  baseUrl: string;
  interwikiPrefix: string;
  capabilities: string[];
  endpoints: {
    handshakeRequest: string;
    handshakeComplete: string;
    manifest: string;
  };
}

export interface FederationManifest {
  protocolVersion: "1.0";
  instance: {
    name: string;
    baseUrl: string;
  };
  generatedAt: string;
  slugs: Array<{ slug: string; title: string; url: string; entityKind?: string }>;
  nodes: Array<{ nodeKey: string; displayName: string; entityKind: string; entryPointTier: number }>;
}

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

function toPublicPeer(row: FederatedPeerRow): PublicPeerView {
  let caps: string[] = [];
  try {
    caps = JSON.parse(row.capabilities_json || "[]");
  } catch {
    caps = [];
  }
  return {
    id: row.id,
    slug: row.slug,
    display_name: row.display_name,
    base_url: row.base_url,
    prefix: row.prefix,
    status: row.status,
    capabilities: caps,
    last_synced_at: row.last_synced_at,
    page_count: Number(row.page_count),
  };
}

export class FederationService {
  constructor(
    private readonly db: DbAdapter,
    private readonly notifier?: AdminNotifier
  ) {}

  getWellKnownDescriptor(publicUrl: string, siteName: string, defaultPrefix?: string): FederationDescriptor {
    const base = normalizeBaseUrl(publicUrl);
    const derivedPrefix =
      defaultPrefix ||
      siteName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .slice(0, 12) ||
      "wiki";
    return {
      protocolVersion: "1.0",
      instanceName: siteName,
      baseUrl: base,
      interwikiPrefix: derivedPrefix,
      capabilities: ["manifest-v1", "interwiki-links", "graph-nodes", "mutual-handshake"],
      endpoints: {
        handshakeRequest: `${base}/api/v1/federation/handshake/request`,
        handshakeComplete: `${base}/api/v1/federation/handshake/complete`,
        manifest: `${base}/api/v1/federation/manifest`,
      },
    };
  }

  async listPeers(includeNonActive = false): Promise<PublicPeerView[]> {
    const sql = includeNonActive
      ? "SELECT * FROM federated_peers ORDER BY status ASC, display_name ASC"
      : "SELECT * FROM federated_peers WHERE status = 'active' ORDER BY display_name ASC";
    const rows = await this.db.query<FederatedPeerRow>(sql);
    return rows.map(toPublicPeer);
  }

  async listHandshakes(status?: string): Promise<FederationHandshakeRow[]> {
    if (status) {
      return this.db.query<FederationHandshakeRow>(
        "SELECT * FROM federation_handshakes WHERE status = ? ORDER BY created_at DESC",
        [status]
      );
    }
    return this.db.query<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes ORDER BY created_at DESC LIMIT 100"
    );
  }

  async receiveInboundHandshake(input: {
    handshakeId?: string;
    peerUrl: string;
    peerName: string;
    proposedPrefix: string;
    callbackUrl?: string;
    challengeNonce?: string;
    requesterNote?: string;
    reviewUrlBase: string;
  }): Promise<FederationHandshakeRow> {
    const peerUrl = normalizeBaseUrl(input.peerUrl);
    const prefix = slugifyPrefix(input.proposedPrefix);
    const id = input.handshakeId?.trim() || `hs_${randomToken(12)}`;
    const nonce = input.challengeNonce?.trim() || randomToken(16);
    const callbackUrl = input.callbackUrl?.trim() || `${peerUrl}/api/v1/federation/handshake/complete`;
    const now = new Date();
    const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString();

    await this.db.execute(
      `INSERT INTO federation_handshakes
       (id, direction, peer_url, peer_name, proposed_prefix, callback_url, challenge_nonce, requester_note, status, expires_at, created_at)
       VALUES (?, 'inbound', ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         peer_name = excluded.peer_name,
         proposed_prefix = excluded.proposed_prefix,
         callback_url = excluded.callback_url,
         requester_note = excluded.requester_note,
         status = 'pending',
         expires_at = excluded.expires_at`,
      [
        id,
        peerUrl,
        input.peerName.trim() || peerUrl,
        prefix,
        callbackUrl,
        nonce,
        (input.requesterNote ?? "").slice(0, 500),
        expires,
        now.toISOString(),
      ]
    );

    const row = await this.db.first<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes WHERE id = ?",
      [id]
    );
    if (!row) throw new Error("Failed to store inbound handshake");

    if (this.notifier) {
      const reviewUrl = `${input.reviewUrlBase.replace(/\/$/, "")}?handshake=${encodeURIComponent(id)}`;
      await this.notifier.notify({
        kind: "federation.handshake_requested",
        title: `Federation request from ${row.peer_name}`,
        body: `${row.peer_name} (${row.peer_url}) requested interwiki prefix "${row.proposed_prefix}:".${row.requester_note ? ` Note: ${row.requester_note}` : ""} Sign in as admin to approve or reject.`,
        actionUrl: reviewUrl,
      });
    }

    return row;
  }

  async sendOutboundHandshake(input: {
    localPublicUrl: string;
    localSiteName: string;
    localPrefix: string;
    targetPeerUrl: string;
    proposedPrefixForTarget?: string;
    note?: string;
    fetchImpl?: typeof fetch;
    skipDiscovery?: boolean;
  }): Promise<{ handshake: FederationHandshakeRow; remoteDescriptor?: FederationDescriptor }> {
    const fetchFn = input.fetchImpl ?? fetch;
    const localUrl = normalizeBaseUrl(input.localPublicUrl);
    const targetUrl = normalizeBaseUrl(input.targetPeerUrl);
    const id = `hs_${randomToken(12)}`;
    const nonce = randomToken(16);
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
      if (remoteDescriptor.endpoints?.handshakeRequest) {
        requestEndpoint = remoteDescriptor.endpoints.handshakeRequest;
      }
    }

    await this.db.execute(
      `INSERT INTO federation_handshakes
       (id, direction, peer_url, peer_name, proposed_prefix, callback_url, challenge_nonce, requester_note, status, expires_at, created_at)
       VALUES (?, 'outbound', ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        id,
        targetUrl,
        peerName,
        remotePrefix,
        `${localUrl}/api/v1/federation/handshake/complete`,
        nonce,
        (input.note ?? "").slice(0, 500),
        expires,
        now.toISOString(),
      ]
    );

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
        requesterNote: input.note ?? "",
      }),
    });
    if (!postRes.ok) {
      throw new Error(`Peer handshake request rejected (HTTP ${postRes.status})`);
    }

    const row = await this.db.first<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes WHERE id = ?",
      [id]
    );
    if (!row) throw new Error("Failed to read outbound handshake");
    return { handshake: row, remoteDescriptor };
  }

  async approveHandshake(input: {
    id: string;
    adminUser: string;
    localPublicUrl: string;
    localSiteName: string;
    localPrefix: string;
    fetchImpl?: typeof fetch;
    skipCallback?: boolean;
  }): Promise<{ handshake: FederationHandshakeRow; peer: PublicPeerView; callbackStatus: string }> {
    const hs = await this.db.first<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes WHERE id = ?",
      [input.id]
    );
    if (!hs) throw new Error("Handshake not found");
    if (hs.status !== "pending") throw new Error(`Handshake is already ${hs.status}`);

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
        params: [
          slug,
          hs.peer_name,
          hs.peer_url,
          slug,
          tokenHash,
          rawSharedToken,
          JSON.stringify(["manifest-v1", "interwiki-links"]),
          now,
        ],
      },
    ]);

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
          token: rawSharedToken,
        }),
      });
      callbackStatus = res.ok ? "delivered" : `failed:${res.status}`;
    }

    const updatedHs = await this.db.first<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes WHERE id = ?",
      [hs.id]
    );
    const peerRow = await this.db.first<FederatedPeerRow>(
      "SELECT * FROM federated_peers WHERE base_url = ?",
      [hs.peer_url]
    );
    if (!updatedHs || !peerRow) throw new Error("Failed to load approved peer");
    return { handshake: updatedHs, peer: toPublicPeer(peerRow), callbackStatus };
  }

  async completeOutboundHandshake(input: {
    handshakeId: string;
    challengeNonce: string;
    peerUrl: string;
    peerName: string;
    peerPrefix: string;
    token: string;
  }): Promise<PublicPeerView> {
    const hs = await this.db.first<FederationHandshakeRow>(
      "SELECT * FROM federation_handshakes WHERE id = ? AND direction = 'outbound'",
      [input.handshakeId]
    );
    if (!hs || hs.status !== "pending") {
      throw new Error("Matching pending outbound handshake not found");
    }
    if (hs.challenge_nonce !== input.challengeNonce) {
      throw new Error("Handshake challenge nonce mismatch");
    }
    const tokenHash = await sha256Hex(input.token);
    const now = new Date().toISOString();
    const prefix = slugifyPrefix(hs.proposed_prefix || input.peerPrefix);

    await this.db.batch([
      {
        sql: `UPDATE federation_handshakes SET status = 'approved', reviewed_by = 'remote-admin', reviewed_at = ? WHERE id = ?`,
        params: [now, hs.id],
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
        params: [
          prefix,
          input.peerName || hs.peer_name,
          normalizeBaseUrl(input.peerUrl || hs.peer_url),
          prefix,
          tokenHash,
          input.token,
          JSON.stringify(["manifest-v1", "interwiki-links"]),
          now,
        ],
      },
    ]);

    const peer = await this.db.first<FederatedPeerRow>(
      "SELECT * FROM federated_peers WHERE base_url = ?",
      [normalizeBaseUrl(input.peerUrl || hs.peer_url)]
    );
    if (!peer) throw new Error("Failed to activate outbound peer");
    return toPublicPeer(peer);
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
    const [pages, nodes] = await Promise.all([
      repo.getAllPages({ limit: 1000 }),
      graphRepo.listNodes({ limit: 1000 }),
    ]);
    return {
      protocolVersion: "1.0",
      instance: { name: siteName, baseUrl: base },
      generatedAt: new Date().toISOString(),
      slugs: pages
        .filter((p) => !p.is_redirect && p.namespace !== 10)
        .map((p) => ({
          slug: p.slug,
          title: p.full_title,
          url: `${base}/wiki/${encodeURIComponent(p.slug)}`,
        })),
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
    if (peer.outbound_token) {
      headers.Authorization = `Bearer ${peer.outbound_token}`;
    }
    const res = await fetchImpl(`${peer.base_url}/api/v1/federation/manifest`, { headers });
    if (!res.ok) {
      throw new Error(`Failed to fetch manifest from ${peer.base_url} (HTTP ${res.status})`);
    }
    const manifest = (await res.json()) as FederationManifest;
    const now = new Date().toISOString();

    const stmts = [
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
    ];
    await this.db.batch(stmts);
    const updated = await this.db.first<FederatedPeerRow>("SELECT * FROM federated_peers WHERE id = ?", [peer.id]);
    return { peer: toPublicPeer(updated!), syncedCount: manifest.slugs.length };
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
