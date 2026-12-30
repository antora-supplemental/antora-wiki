import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { WikiClient } from "./client.js";

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (args[i + 1] && !args[i + 1].startsWith("--")) {
        flags[a.slice(2)] = args[++i];
      } else {
        flags[a.slice(2)] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function readStdin(): Promise<string> {
  return new Promise((res, rej) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => res(data));
    process.stdin.on("error", rej);
  });
}

function printHelp() {
  console.log(`antora-wiki — Remote CLI for Antora Supplemental Hybrid Wiki

USAGE:
  antora-wiki <command> [args] [--url URL] [--token TOKEN] [--json]

COMMANDS:
  get <title> [--raw]                     Fetch a wiki page
  edit <title> --file <p>|--stdin         Create or update a page
       [--format wikitext|centrmark|markdown|asciidoc|plain]
       [--harness H] [--model M] [--audience A] [--usage-context U]
       [--status S] [--diataxis D] [--doc-type T] [--keywords a,b]
       [--description TXT] [--canonical-docs-url URL]
  move <from> <to> [--no-redirect]        Move a page
  delete <title> [--summary S]            Soft-delete a page (admin)
  history <title> [--limit N]             Show revision history
  search <query> [--scope all|wiki|docs]  Unified FTS5 search
  list [--namespace N] [--prefix P]       List pages
  templates                               List installed templates
  antora-sync <site-dir|manifest.json>    Ingest Antora 3 manifest + fragments
  backup [status|run|download] [--out F]  Manage Git backup snapshots
  settings [get|set <key> <value>]        Read or update wiki settings

ENV:
  ANTORA_WIKI_URL    Base URL (default: http://127.0.0.1:4321)
  ANTORA_WIKI_TOKEN  Bearer API token`);
}

export async function main(argv: string[]): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const cmd = positional[0];
  if (!cmd || cmd === "help" || flags.help) {
    printHelp();
    return 0;
  }

  const baseUrl = String(flags.url || process.env.ANTORA_WIKI_URL || "http://127.0.0.1:4321");
  const token = (flags.token ? String(flags.token) : process.env.ANTORA_WIKI_TOKEN) || undefined;
  const asJson = Boolean(flags.json);
  const client = new WikiClient({ baseUrl, token });

  const emit = (val: unknown, text?: string) => {
    if (asJson) console.log(JSON.stringify(val, null, 2));
    else console.log(text ?? (typeof val === "string" ? val : JSON.stringify(val, null, 2)));
  };

  try {
    switch (cmd) {
      case "get": {
        const title = positional[1];
        if (!title) throw new Error("Missing <title>");
        const data = await client.getPage(title);
        if (flags.raw && !asJson) emit(data, data.raw);
        else emit(data, `${data.title} (rev #${data.latestRevId}, ${data.contentModel})\n---\n${data.raw}`);
        return 0;
      }
      case "edit":
      case "create": {
        const title = positional[1];
        if (!title) throw new Error("Missing <title>");
        const content = flags.file
          ? readFileSync(String(flags.file), "utf8")
          : flags.stdin
            ? await readStdin()
            : String(flags.content || "");
        const metadata: Record<string, string | string[]> = {};
        if (typeof flags.description === "string") metadata.description = flags.description;
        if (typeof flags.audience === "string") metadata.audience = flags.audience;
        if (typeof flags["usage-context"] === "string") metadata.usageContext = flags["usage-context"];
        if (typeof flags.status === "string") metadata.status = flags.status;
        if (typeof flags.diataxis === "string") metadata.diataxis = flags.diataxis;
        if (typeof flags["doc-type"] === "string") metadata.docType = flags["doc-type"];
        if (typeof flags.keywords === "string") {
          metadata.keywords = flags.keywords.split(",").map((s) => s.trim()).filter(Boolean);
        }
        if (typeof flags["canonical-docs-url"] === "string") metadata.canonicalDocsUrl = flags["canonical-docs-url"];
        const res = await client.putPage(title, {
          content,
          contentModel: flags.format ? String(flags.format) : flags["content-model"] ? String(flags["content-model"]) : flags.model && ["wikitext", "centrmark", "markdown", "asciidoc", "plain", "json", "css", "javascript"].includes(String(flags.model)) ? String(flags.model) : undefined,
          summary: flags.summary ? String(flags.summary) : "Updated via antora-wiki CLI",
          section: flags.section ? Number(flags.section) : undefined,
          isMinor: Boolean(flags.minor),
          harness: typeof flags.harness === "string" ? flags.harness : undefined,
          model: typeof flags.model === "string" && !["wikitext", "centrmark", "markdown", "asciidoc", "plain", "json", "css", "javascript"].includes(flags.model) ? flags.model : undefined,
          metadata: Object.keys(metadata).length ? (metadata as any) : undefined,
        });
        emit(res, `Saved ${res.title} as rev #${res.revId} (${res.sizeDelta >= 0 ? "+" : ""}${res.sizeDelta} bytes)`);
        return 0;
      }
      case "move": {
        const [from, to] = positional.slice(1);
        if (!from || !to) throw new Error("Usage: antora-wiki move <from> <to>");
        const res = await client.movePage(from, to, !flags["no-redirect"], flags.summary ? String(flags.summary) : "");
        emit(res, `Moved ${res.fromSlug} -> ${res.toSlug}`);
        return 0;
      }
      case "delete": {
        const title = positional[1];
        if (!title) throw new Error("Missing <title>");
        const res = await client.deletePage(title, flags.summary ? String(flags.summary) : "");
        emit(res, `Deleted ${title}`);
        return 0;
      }
      case "history": {
        const title = positional[1];
        if (!title) throw new Error("Missing <title>");
        const res = await client.history(title, Number(flags.limit || 20));
        emit(
          res,
          res.revisions.map((r: any) => `#${r.id} ${r.created_at.slice(0, 16)} ${r.author_name} (${r.size_delta >= 0 ? "+" : ""}${r.size_delta}) ${r.summary}`).join("\n")
        );
        return 0;
      }
      case "search": {
        const q = positional.slice(1).join(" ");
        if (!q) throw new Error("Missing <query>");
        const res = await client.search(q, String(flags.scope || "all"));
        emit(
          res,
          [
            `Wiki (${res.wiki.length}):`,
            ...res.wiki.map((w: any) => `  - ${w.title} (/wiki/${w.slug})`),
            `Antora Docs (${res.docs.length}):`,
            ...res.docs.map((d: any) => `  - ${d.title} [${d.coord}] -> ${d.url}`),
          ].join("\n")
        );
        return 0;
      }
      case "list": {
        const ns = flags.namespace !== undefined ? Number(flags.namespace) : undefined;
        const res = await client.list(ns, flags.prefix ? String(flags.prefix) : undefined);
        emit(res, res.pages.map((p: any) => `${p.full_title}\t[${p.content_model}]`).join("\n"));
        return 0;
      }
      case "templates": {
        const res = await client.templates();
        emit(res, res.templates.map((t: any) => t.full_title).join("\n"));
        return 0;
      }
      case "antora-sync": {
        const input = positional[1];
        if (!input) throw new Error("Usage: antora-wiki antora-sync <site-dir|manifest.json>");
        const abs = resolve(input);
        const manifestPath = existsSync(join(abs, "_/wiki-bridge/manifest.json"))
          ? join(abs, "_/wiki-bridge/manifest.json")
          : abs;
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        const res = await client.ingestManifest(manifest);
        emit(res, `Synced ${res.manifestVersion}: ${res.pageCount} pages, ${res.driftedRefs?.length || 0} drifted refs`);
        return 0;
      }
      case "backup": {
        const sub = positional[1] || "status";
        if (sub === "run") {
          const res = await client.backupRun();
          emit(res, `${res.status}: ${res.message}`);
        } else if (sub === "download") {
          const res = await client.backupDownload();
          if (flags.out) {
            writeFileSync(String(flags.out), JSON.stringify(res, null, 2), "utf8");
            emit({ out: flags.out, pageCount: res.manifest?.pageCount }, `Wrote backup archive to ${flags.out}`);
          } else {
            emit(res);
          }
        } else {
          const res = await client.backupStatus();
          emit(res, res.runs.map((r: any) => `${r.created_at.slice(0, 16)} [${r.status}] ${r.trigger_kind} ${r.message}`).join("\n") || "No backup runs yet.");
        }
        return 0;
      }
      case "settings": {
        const sub = positional[1] || "get";
        if (sub === "set") {
          const [key, value] = positional.slice(2);
          if (!key || value === undefined) throw new Error("Usage: antora-wiki settings set <key> <value>");
          const res = await client.updateSettings({ [key]: value });
          emit(res, `Updated ${key}=${value}`);
        } else {
          const res = await client.getSettings();
          emit(res, Object.entries(res.settings).map(([k, v]) => `${k} = ${v}`).join("\n"));
        }
        return 0;
      }
      default:
        throw new Error(`Unknown command: ${cmd}`);
    }
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}
