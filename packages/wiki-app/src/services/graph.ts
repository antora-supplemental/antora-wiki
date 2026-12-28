import type { DbAdapter } from "../db/adapter.js";

export type EntityKind =
  | "abstraction"
  | "implementation"
  | "subsystem"
  | "registry_key"
  | "policy_admx"
  | "cloud_service"
  | "interop_app"
  | "source_repo"
  | "concept";

export type EdgeType =
  | "implements"
  | "aliases"
  | "contains"
  | "configured_by"
  | "observed_in"
  | "depends_on"
  | "supersedes"
  | "conflicts_with"
  | "documents"
  | "related_to";

export interface GraphNodeRow {
  id: number;
  node_key: string;
  page_id: number | null;
  entity_kind: EntityKind;
  display_name: string;
  summary: string;
  entry_point_tier: number;
  slice_tags_json: string;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface GraphNodeView extends Omit<GraphNodeRow, "slice_tags_json" | "metadata_json"> {
  slice_tags: string[];
  metadata: Record<string, unknown>;
  page_slug?: string | null;
  page_title?: string | null;
}

export interface GraphEdgeRow {
  id: number;
  from_node_id: number;
  to_node_id: number;
  edge_type: EdgeType;
  root_eligible: number;
  directionality: "directed" | "bidirectional";
  label: string;
  weight: number;
  created_at: string;
}

export interface SliceDefinition {
  id: number;
  slug: string;
  name: string;
  description: string;
  edge_types: EdgeType[];
  root_kinds: EntityKind[];
  include_contextual: boolean;
  sort_order: number;
}

export interface SliceTreeNode {
  node: GraphNodeView;
  edge_type_from_parent: EdgeType | null;
  edge_label: string;
  children: SliceTreeNode[];
}

export interface EgoEdgeItem {
  edge_id: number;
  edge_type: EdgeType;
  direction: "outbound" | "inbound";
  directionality: "directed" | "bidirectional";
  root_eligible: boolean;
  label: string;
  neighbor: GraphNodeView;
}

export interface ClaimProvenanceRow {
  id: number;
  page_id: number | null;
  node_id: number | null;
  claim_summary: string;
  scope_key: string;
  scope_label: string;
  verification_status: "verified" | "observed" | "undocumented" | "deprecated" | "disputed";
  reproducible_snippet: string;
  source_url: string;
  author_name: string;
  author_tier: string;
  observed_at: string;
  created_at: string;
}

export interface UserBadgeRow {
  id: number;
  user_id: number | null;
  author_name: string;
  badge_kind: "official_vendor" | "recognized_expert" | "maintainer" | "community";
  badge_label: string;
  organization: string;
  reputation_score: number;
  verified_by: string;
  verified_at: string | null;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toNodeView(row: GraphNodeRow & { page_slug?: string | null; page_title?: string | null }): GraphNodeView {
  return {
    id: row.id,
    node_key: row.node_key,
    page_id: row.page_id,
    entity_kind: row.entity_kind,
    display_name: row.display_name,
    summary: row.summary,
    entry_point_tier: Number(row.entry_point_tier),
    slice_tags: safeJsonParse<string[]>(row.slice_tags_json, []),
    metadata: safeJsonParse<Record<string, unknown>>(row.metadata_json, {}),
    page_slug: row.page_slug ?? null,
    page_title: row.page_title ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export class GraphRepository {
  constructor(private readonly db: DbAdapter) {}

  async upsertNode(input: {
    nodeKey: string;
    pageId?: number | null;
    entityKind: EntityKind;
    displayName: string;
    summary?: string;
    entryPointTier?: number;
    sliceTags?: string[];
    metadata?: Record<string, unknown>;
  }): Promise<GraphNodeView> {
    const now = new Date().toISOString();
    const key = input.nodeKey.trim();
    if (!key) throw new Error("nodeKey is required");
    const tier = input.entryPointTier ? 1 : 0;
    await this.db.execute(
      `INSERT INTO graph_nodes (node_key, page_id, entity_kind, display_name, summary, entry_point_tier, slice_tags_json, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(node_key) DO UPDATE SET
         page_id = COALESCE(excluded.page_id, graph_nodes.page_id),
         entity_kind = excluded.entity_kind,
         display_name = excluded.display_name,
         summary = excluded.summary,
         entry_point_tier = excluded.entry_point_tier,
         slice_tags_json = excluded.slice_tags_json,
         metadata_json = excluded.metadata_json,
         updated_at = excluded.updated_at`,
      [
        key,
        input.pageId ?? null,
        input.entityKind,
        input.displayName.trim(),
        input.summary ?? "",
        tier,
        JSON.stringify(input.sliceTags ?? []),
        JSON.stringify(input.metadata ?? {}),
        now,
        now,
      ]
    );
    const node = await this.getNodeByKey(key);
    if (!node) throw new Error(`Failed to read graph node ${key}`);
    return node;
  }

  async getNodeByKey(nodeKey: string): Promise<GraphNodeView | null> {
    const row = await this.db.first<GraphNodeRow & { page_slug?: string | null; page_title?: string | null }>(
      `SELECT gn.*, p.slug AS page_slug, p.full_title AS page_title
       FROM graph_nodes gn
       LEFT JOIN pages p ON p.id = gn.page_id
       WHERE gn.node_key = ?`,
      [nodeKey]
    );
    return row ? toNodeView(row) : null;
  }

  async listNodes(opts: { kind?: string; tier?: number; limit?: number } = {}): Promise<GraphNodeView[]> {
    const conds: string[] = [];
    const params: unknown[] = [];
    if (opts.kind) {
      conds.push("gn.entity_kind = ?");
      params.push(opts.kind);
    }
    if (opts.tier !== undefined) {
      conds.push("gn.entry_point_tier = ?");
      params.push(opts.tier);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    params.push(Math.min(Math.max(opts.limit ?? 200, 1), 1000));
    const rows = await this.db.query<GraphNodeRow & { page_slug?: string | null; page_title?: string | null }>(
      `SELECT gn.*, p.slug AS page_slug, p.full_title AS page_title
       FROM graph_nodes gn
       LEFT JOIN pages p ON p.id = gn.page_id
       ${where}
       ORDER BY gn.entry_point_tier DESC, gn.display_name ASC
       LIMIT ?`,
      params
    );
    return rows.map(toNodeView);
  }

  async addEdge(input: {
    fromNodeKey: string;
    toNodeKey: string;
    edgeType: EdgeType;
    rootEligible?: boolean;
    directionality?: "directed" | "bidirectional";
    label?: string;
    weight?: number;
  }): Promise<{ id: number; fromNodeKey: string; toNodeKey: string; edgeType: EdgeType }> {
    const from = await this.getNodeByKey(input.fromNodeKey);
    const to = await this.getNodeByKey(input.toNodeKey);
    if (!from || !to) {
      throw new Error(`Edge endpoints must exist (from=${input.fromNodeKey}, to=${input.toNodeKey})`);
    }
    const rootEligible = input.rootEligible === false ? 0 : 1;
    const directionality = input.directionality === "bidirectional" ? "bidirectional" : "directed";
    await this.db.execute(
      `INSERT INTO graph_edges (from_node_id, to_node_id, edge_type, root_eligible, directionality, label, weight)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(from_node_id, to_node_id, edge_type) DO UPDATE SET
         root_eligible = excluded.root_eligible,
         directionality = excluded.directionality,
         label = excluded.label,
         weight = excluded.weight`,
      [from.id, to.id, input.edgeType, rootEligible, directionality, input.label ?? "", input.weight ?? 0]
    );
    const row = await this.db.first<{ id: number }>(
      "SELECT id FROM graph_edges WHERE from_node_id = ? AND to_node_id = ? AND edge_type = ?",
      [from.id, to.id, input.edgeType]
    );
    return { id: row?.id ?? 0, fromNodeKey: from.node_key, toNodeKey: to.node_key, edgeType: input.edgeType };
  }

  async listSlices(): Promise<SliceDefinition[]> {
    const rows = await this.db.query<{
      id: number;
      slug: string;
      name: string;
      description: string;
      edge_types_json: string;
      root_kinds_json: string;
      include_contextual: number;
      sort_order: number;
    }>("SELECT * FROM slice_definitions ORDER BY sort_order ASC, name ASC");
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      edge_types: safeJsonParse<EdgeType[]>(r.edge_types_json, []),
      root_kinds: safeJsonParse<EntityKind[]>(r.root_kinds_json, []),
      include_contextual: Boolean(r.include_contextual),
      sort_order: r.sort_order,
    }));
  }

  async getSliceTree(sliceSlug: string): Promise<{
    slice: SliceDefinition;
    roots: SliceTreeNode[];
    hiddenContextualEdgeCount: number;
    totalNodesInSlice: number;
  } | null> {
    const slices = await this.listSlices();
    const slice = slices.find((s) => s.slug === sliceSlug);
    if (!slice) return null;

    const nodes = await this.listNodes({ limit: 1000 });
    const nodeById = new Map<number, GraphNodeView>();
    for (const n of nodes) nodeById.set(n.id, n);

    const allEdges = await this.db.query<GraphEdgeRow>("SELECT * FROM graph_edges ORDER BY weight DESC, id ASC");
    const allowedTypes = new Set<EdgeType>(slice.edge_types);
    const activeEdges: GraphEdgeRow[] = [];
    let hiddenContextualEdgeCount = 0;

    for (const e of allEdges) {
      if (!allowedTypes.has(e.edge_type)) {
        if (!e.root_eligible) hiddenContextualEdgeCount++;
        continue;
      }
      if (!slice.include_contextual && !e.root_eligible) {
        hiddenContextualEdgeCount++;
        continue;
      }
      activeEdges.push(e);
    }

    const outgoing = new Map<number, GraphEdgeRow[]>();
    const hasParent = new Set<number>();
    for (const e of activeEdges) {
      const list = outgoing.get(e.from_node_id) ?? [];
      list.push(e);
      outgoing.set(e.from_node_id, list);
      hasParent.add(e.to_node_id);
    }

    const rootKinds = new Set<EntityKind>(slice.root_kinds);
    // Strict Entry-Point Tier anchor filter prevents "300 Tier-1 categories" pollution.
    const rootCandidates = nodes.filter((n) => {
      if (n.entry_point_tier !== 1) return false;
      if (rootKinds.size > 0 && !rootKinds.has(n.entity_kind)) return false;
      if (hasParent.has(n.id) && !slice.include_contextual) return false;
      return true;
    });

    // If a lens slice marks all anchors as having parents (e.g. cyclic dependency lens), still show tier-1 anchors.
    const effectiveRoots =
      rootCandidates.length > 0
        ? rootCandidates
        : nodes.filter((n) => n.entry_point_tier === 1 && (rootKinds.size === 0 || rootKinds.has(n.entity_kind)));

    const seenInSlice = new Set<number>();
    const buildSubtree = (
      node: GraphNodeView,
      edgeType: EdgeType | null,
      edgeLabel: string,
      ancestors: Set<number>
    ): SliceTreeNode => {
      seenInSlice.add(node.id);
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(node.id);
      const children: SliceTreeNode[] = [];
      for (const e of outgoing.get(node.id) ?? []) {
        if (nextAncestors.has(e.to_node_id)) continue;
        const target = nodeById.get(e.to_node_id);
        if (!target) continue;
        children.push(buildSubtree(target, e.edge_type, e.label, nextAncestors));
      }
      return {
        node,
        edge_type_from_parent: edgeType,
        edge_label: edgeLabel,
        children,
      };
    };

    const roots = effectiveRoots.map((n) => buildSubtree(n, null, "", new Set()));
    return {
      slice,
      roots,
      hiddenContextualEdgeCount,
      totalNodesInSlice: seenInSlice.size,
    };
  }

  async getEgoGraph(nodeKey: string): Promise<{
    focus: GraphNodeView;
    outbound: EgoEdgeItem[];
    inbound: EgoEdgeItem[];
    groupedByType: Record<string, EgoEdgeItem[]>;
    claims: ClaimProvenanceRow[];
  } | null> {
    const focus = await this.getNodeByKey(nodeKey);
    if (!focus) return null;

    const nodes = await this.listNodes({ limit: 1000 });
    const nodeById = new Map<number, GraphNodeView>();
    for (const n of nodes) nodeById.set(n.id, n);

    const outRows = await this.db.query<GraphEdgeRow>(
      "SELECT * FROM graph_edges WHERE from_node_id = ? ORDER BY edge_type ASC, weight DESC, id ASC",
      [focus.id]
    );
    const inRows = await this.db.query<GraphEdgeRow>(
      "SELECT * FROM graph_edges WHERE to_node_id = ? ORDER BY edge_type ASC, weight DESC, id ASC",
      [focus.id]
    );

    const outbound: EgoEdgeItem[] = [];
    for (const e of outRows) {
      const neighbor = nodeById.get(e.to_node_id);
      if (!neighbor) continue;
      outbound.push({
        edge_id: e.id,
        edge_type: e.edge_type,
        direction: "outbound",
        directionality: e.directionality,
        root_eligible: Boolean(e.root_eligible),
        label: e.label,
        neighbor,
      });
    }

    const inbound: EgoEdgeItem[] = [];
    for (const e of inRows) {
      const neighbor = nodeById.get(e.from_node_id);
      if (!neighbor) continue;
      inbound.push({
        edge_id: e.id,
        edge_type: e.edge_type,
        direction: "inbound",
        directionality: e.directionality,
        root_eligible: Boolean(e.root_eligible),
        label: e.label,
        neighbor,
      });
    }

    const groupedByType: Record<string, EgoEdgeItem[]> = {};
    for (const item of [...outbound, ...inbound]) {
      groupedByType[item.edge_type] = groupedByType[item.edge_type] ?? [];
      groupedByType[item.edge_type].push(item);
    }

    const claims = await this.listClaims({ nodeId: focus.id, pageId: focus.page_id ?? undefined });
    return { focus, outbound, inbound, groupedByType, claims };
  }

  async addClaim(input: {
    pageId?: number | null;
    nodeId?: number | null;
    claimSummary: string;
    scopeKey: string;
    scopeLabel?: string;
    verificationStatus?: ClaimProvenanceRow["verification_status"];
    reproducibleSnippet?: string;
    sourceUrl?: string;
    authorName?: string;
    authorTier?: string;
    observedAt?: string;
  }): Promise<ClaimProvenanceRow> {
    const res = await this.db.execute(
      `INSERT INTO claim_provenance
       (page_id, node_id, claim_summary, scope_key, scope_label, verification_status, reproducible_snippet, source_url, author_name, author_tier, observed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.pageId ?? null,
        input.nodeId ?? null,
        input.claimSummary.trim(),
        input.scopeKey.trim(),
        input.scopeLabel ?? input.scopeKey.trim(),
        input.verificationStatus ?? "observed",
        input.reproducibleSnippet ?? "",
        input.sourceUrl ?? "",
        input.authorName ?? "Anonymous",
        input.authorTier ?? "community",
        input.observedAt ?? new Date().toISOString().slice(0, 10),
      ]
    );
    const row = await this.db.first<ClaimProvenanceRow>("SELECT * FROM claim_provenance WHERE id = ?", [
      res.lastInsertRowid,
    ]);
    if (!row) throw new Error("Failed to create claim provenance row");
    return row;
  }

  async listClaims(filter: { pageId?: number; nodeId?: number; scopeKey?: string; limit?: number } = {}): Promise<ClaimProvenanceRow[]> {
    const conds: string[] = [];
    const params: unknown[] = [];
    if (filter.pageId && filter.nodeId) {
      conds.push("(page_id = ? OR node_id = ?)");
      params.push(filter.pageId, filter.nodeId);
    } else if (filter.pageId) {
      conds.push("page_id = ?");
      params.push(filter.pageId);
    } else if (filter.nodeId) {
      conds.push("node_id = ?");
      params.push(filter.nodeId);
    }
    if (filter.scopeKey) {
      conds.push("scope_key = ?");
      params.push(filter.scopeKey);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    params.push(Math.min(Math.max(filter.limit ?? 100, 1), 500));
    return this.db.query<ClaimProvenanceRow>(
      `SELECT * FROM claim_provenance ${where} ORDER BY observed_at DESC, id DESC LIMIT ?`,
      params
    );
  }

  async upsertBadge(input: {
    userId?: number | null;
    authorName: string;
    badgeKind: UserBadgeRow["badge_kind"];
    badgeLabel: string;
    organization?: string;
    reputationScore?: number;
    verifiedBy?: string;
  }): Promise<UserBadgeRow> {
    const now = new Date().toISOString();
    await this.db.execute(
      `INSERT INTO user_badges (user_id, author_name, badge_kind, badge_label, organization, reputation_score, verified_by, verified_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(author_name, badge_kind) DO UPDATE SET
         user_id = COALESCE(excluded.user_id, user_badges.user_id),
         badge_label = excluded.badge_label,
         organization = excluded.organization,
         reputation_score = excluded.reputation_score,
         verified_by = excluded.verified_by,
         verified_at = excluded.verified_at`,
      [
        input.userId ?? null,
        input.authorName.trim(),
        input.badgeKind,
        input.badgeLabel.trim(),
        input.organization ?? "",
        Number(input.reputationScore ?? 0),
        input.verifiedBy ?? "admin",
        now,
      ]
    );
    const row = await this.db.first<UserBadgeRow>(
      "SELECT * FROM user_badges WHERE author_name = ? AND badge_kind = ?",
      [input.authorName.trim(), input.badgeKind]
    );
    if (!row) throw new Error("Failed to save badge");
    return row;
  }

  async listBadges(authorName?: string): Promise<UserBadgeRow[]> {
    if (authorName) {
      return this.db.query<UserBadgeRow>(
        "SELECT * FROM user_badges WHERE lower(author_name) = lower(?) ORDER BY reputation_score DESC",
        [authorName]
      );
    }
    return this.db.query<UserBadgeRow>("SELECT * FROM user_badges ORDER BY reputation_score DESC, author_name ASC");
  }
}
