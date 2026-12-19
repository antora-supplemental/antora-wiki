import type { WikiRepository } from "../db/repository.js";
import type { WikiEnv } from "../env.js";

function extForModel(model: string): string {
  switch (model) {
    case "markdown": return "md";
    case "asciidoc": return "adoc";
    case "json": return "json";
    case "css": return "css";
    case "javascript": return "js";
    case "plain": return "txt";
    default: return "wiki";
  }
}

export async function buildBackupSnapshot(repo: WikiRepository): Promise<{
  manifest: { exportedAt: string; siteName: string; pageCount: number; format: string };
  files: Array<{ path: string; content: string }>;
}> {
  const [settings, pages] = await Promise.all([repo.getSettings(), repo.exportAllPagesForBackup()]);
  const exportedAt = new Date().toISOString();
  const files: Array<{ path: string; content: string }> = [];

  for (const p of pages) {
    const ext = extForModel(p.content_model);
    const safeSlug = p.slug.replace(/:/g, "/");
    const folder = p.namespace === 10 ? "templates" : "pages";
    const header = [
      "---",
      `title: ${JSON.stringify(p.full_title)}`,
      `slug: ${JSON.stringify(p.slug)}`,
      `namespace: ${p.namespace}`,
      `content_model: ${p.content_model}`,
      `rev_id: ${p.rev_id}`,
      `updated_at: ${p.updated_at}`,
      `author: ${JSON.stringify(p.author_name)}`,
      "---",
      "",
    ].join("\n");
    files.push({ path: `${folder}/${safeSlug}.${ext}`, content: header + p.raw_content });
  }

  const manifest = {
    exportedAt,
    siteName: settings.site_name,
    pageCount: pages.length,
    format: "antora-wiki-backup-v1",
  };
  files.push({ path: "meta/manifest.json", content: JSON.stringify(manifest, null, 2) + "\n" });
  files.push({
    path: "meta/revisions-snapshot.ndjson",
    content: pages.map((p) => JSON.stringify({ slug: p.slug, rev_id: p.rev_id, author: p.author_name, summary: p.summary, updated_at: p.updated_at })).join("\n") + "\n",
  });

  return { manifest, files };
}

/**
 * Atomic GitHub backup using the Git Data API (works natively in Cloudflare Workers & Node, no git binary needed).
 */
export async function runGitHubBackup(
  repo: WikiRepository,
  env: WikiEnv,
  triggerKind: "scheduled" | "manual"
): Promise<{ status: "ok" | "skipped" | "error"; commitSha?: string; pageCount: number; message: string }> {
  const started = Date.now();
  const settings = await repo.getSettings();
  const targetRepo = (settings.backup_repo || env.GITHUB_BACKUP_REPO || "").trim();
  const branch = (settings.backup_branch || env.GITHUB_BACKUP_BRANCH || "main").trim();
  const prefix = (settings.backup_path_prefix || "wiki-backup").replace(/^\/+|\/+$/g, "");
  const token = env.GITHUB_BACKUP_TOKEN;

  if (!targetRepo || !token) {
    const msg = !targetRepo
      ? "Skipped: backup repository (owner/repo) is not configured in Special:Settings."
      : "Skipped: GITHUB_BACKUP_TOKEN secret is not set. Download snapshot archives directly from Special:Settings.";
    await repo.recordBackupRun({
      triggerKind,
      target: targetRepo || "unconfigured",
      status: "skipped",
      pageCount: 0,
      durationMs: Date.now() - started,
      message: msg,
    });
    return { status: "skipped", pageCount: 0, message: msg };
  }

  try {
    const snapshot = await buildBackupSnapshot(repo);
    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "antora-wiki-backup/0.1.0",
      "Content-Type": "application/json",
    };
    const apiBase = `https://api.github.com/repos/${targetRepo}`;

    // 1. Get current branch HEAD commit
    const refRes = await fetch(`${apiBase}/git/ref/heads/${encodeURIComponent(branch)}`, { headers: ghHeaders });
    if (!refRes.ok) {
      throw new Error(`GitHub ref lookup failed (${refRes.status}): ${await refRes.text()}`);
    }
    const refData = (await refRes.json()) as { object: { sha: string } };
    const parentCommitSha = refData.object.sha;

    const commitRes = await fetch(`${apiBase}/git/commits/${parentCommitSha}`, { headers: ghHeaders });
    if (!commitRes.ok) throw new Error(`GitHub commit lookup failed (${commitRes.status})`);
    const commitData = (await commitRes.json()) as { tree: { sha: string } };

    // 2. Create a new tree containing all exported wiki files
    const treeEntries = snapshot.files.map((f) => ({
      path: prefix ? `${prefix}/${f.path}` : f.path,
      mode: "100644",
      type: "blob",
      content: f.content,
    }));

    const treeRes = await fetch(`${apiBase}/git/trees`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({ base_tree: commitData.tree.sha, tree: treeEntries }),
    });
    if (!treeRes.ok) throw new Error(`GitHub tree creation failed (${treeRes.status}): ${await treeRes.text()}`);
    const treeData = (await treeRes.json()) as { sha: string };

    // 3. Create commit
    const newCommitRes = await fetch(`${apiBase}/git/commits`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({
        message: `wiki-backup(${triggerKind}): ${snapshot.manifest.pageCount} pages @ ${snapshot.manifest.exportedAt}`,
        tree: treeData.sha,
        parents: [parentCommitSha],
      }),
    });
    if (!newCommitRes.ok) throw new Error(`GitHub commit creation failed (${newCommitRes.status})`);
    const newCommitData = (await newCommitRes.json()) as { sha: string };

    // 4. Move branch ref atomically
    const updRes = await fetch(`${apiBase}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "PATCH",
      headers: ghHeaders,
      body: JSON.stringify({ sha: newCommitData.sha }),
    });
    if (!updRes.ok) throw new Error(`GitHub ref update failed (${updRes.status})`);

    const msg = `Backed up ${snapshot.manifest.pageCount} pages to ${targetRepo}@${branch}`;
    await repo.recordBackupRun({
      triggerKind,
      target: `${targetRepo}@${branch}`,
      status: "ok",
      commitSha: newCommitData.sha,
      pageCount: snapshot.manifest.pageCount,
      durationMs: Date.now() - started,
      message: msg,
    });
    return { status: "ok", commitSha: newCommitData.sha, pageCount: snapshot.manifest.pageCount, message: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await repo.recordBackupRun({
      triggerKind,
      target: `${targetRepo}@${branch}`,
      status: "error",
      pageCount: 0,
      durationMs: Date.now() - started,
      message: msg,
    });
    return { status: "error", pageCount: 0, message: msg };
  }
}

export function isScheduledBackupDue(schedule: string, lastBackupAt: string, nowMs = Date.now()): boolean {
  if (schedule !== "daily" && schedule !== "weekly") return false;
  if (!lastBackupAt) return true;
  const lastMs = Date.parse(lastBackupAt);
  if (Number.isNaN(lastMs)) return true;
  const thresholdMs = schedule === "daily" ? 23.5 * 3600_000 : 6.9 * 24 * 3600_000;
  return nowMs - lastMs >= thresholdMs;
}
