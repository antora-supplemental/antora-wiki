import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { WikiClient } from "../src/client.js";

test("WikiClient sends bearer token and handles CRUD requests", async () => {
  const seen: Array<{ method: string; url: string; auth: string }> = [];
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method || "", url: req.url || "", auth: req.headers.authorization || "" });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true, title: "Main Page", latestRevId: 1, raw: "hello" }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address() as { port: number };
  try {
    const client = new WikiClient({ baseUrl: `http://127.0.0.1:${addr.port}`, token: "tok123" });
    const res = await client.getPage("Main_Page");
    assert.equal(res.ok, true);
    assert.equal(seen[0].auth, "Bearer tok123");
    assert.equal(seen[0].url, "/api/v1/pages/Main_Page");
  } finally {
    server.close();
  }
});
