export interface WikiClientOptions {
  baseUrl: string;
  token?: string;
}

export class WikiClient {
  readonly baseUrl: string;
  readonly token?: string;

  constructor(opts: WikiClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.token = opts.token;
  }

  private headers(json = true): Record<string, string> {
    const h: Record<string, string> = {};
    if (json) h["Content-Type"] = "application/json";
    if (this.token) h["Authorization"] = `Bearer ${this.token}`;
    return h;
  }

  async request<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${method} ${path}: ${typeof parsed === "string" ? parsed : parsed.error || JSON.stringify(parsed)}`);
    }
    return parsed as T;
  }

  getPage(title: string) {
    return this.request("GET", `/api/v1/pages/${encodeURIComponent(title)}`);
  }

  putPage(
    title: string,
    payload: {
      content: string;
      contentModel?: string;
      summary?: string;
      section?: number;
      isMinor?: boolean;
      baseRevId?: number;
      harness?: string;
      model?: string;
      metadata?: {
        description?: string;
        audience?: string;
        usageContext?: string;
        status?: string;
        diataxis?: string;
        docType?: string;
        keywords?: string[];
        canonicalDocsUrl?: string;
      };
    }
  ) {
    return this.request("PUT", `/api/v1/pages/${encodeURIComponent(title)}`, payload);
  }

  movePage(from: string, to: string, leaveRedirect = true, summary = "") {
    return this.request("POST", `/api/v1/pages/${encodeURIComponent(from)}/move`, { to, leaveRedirect, summary });
  }

  deletePage(title: string, summary = "") {
    return this.request("DELETE", `/api/v1/pages/${encodeURIComponent(title)}?summary=${encodeURIComponent(summary)}`);
  }

  history(title: string, limit = 20) {
    return this.request("GET", `/api/v1/pages/${encodeURIComponent(title)}/revisions?limit=${limit}`);
  }

  search(q: string, scope = "all", limit = 20) {
    return this.request("GET", `/api/v1/search?q=${encodeURIComponent(q)}&scope=${encodeURIComponent(scope)}&limit=${limit}`);
  }

  list(namespace?: number, prefix?: string) {
    const qs = new URLSearchParams();
    if (namespace !== undefined) qs.set("namespace", String(namespace));
    if (prefix) qs.set("prefix", prefix);
    return this.request("GET", `/api/v1/pages${qs.toString() ? "?" + qs.toString() : ""}`);
  }

  templates() {
    return this.request("GET", "/api/v1/templates");
  }

  ingestManifest(manifest: unknown) {
    return this.request("POST", "/api/v1/antora/ingest", manifest);
  }

  backupStatus() {
    return this.request("GET", "/api/v1/backup/history");
  }

  backupRun() {
    return this.request("POST", "/api/v1/backup/run");
  }

  backupDownload() {
    return this.request("GET", "/api/v1/backup/download");
  }

  getSettings() {
    return this.request("GET", "/api/v1/settings");
  }

  updateSettings(patch: Record<string, string>) {
    return this.request("PUT", "/api/v1/settings", patch);
  }
}
