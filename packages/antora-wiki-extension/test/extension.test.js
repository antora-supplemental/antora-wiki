"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { extractArticleParts, register } = require("../lib/index.js");
const { createWikiMacrosExtension } = require("../lib/asciidoc-wiki-macros.js");

test("extractArticleParts parses headings, sect1 sections, and plainText", () => {
  const html = `<html><body><article class="doc"><h1>Doc Title</h1><div class="sect1"><h2 id="two-turn-contract">Two-Turn Contract</h2><div class="sectionbody"><p>Hello Antora 3 fragment!</p></div></div></article></body></html>`;
  const parts = extractArticleParts(html);
  assert.ok(parts.bodyHtml.includes("Doc Title"));
  assert.ok(parts.sections["two-turn-contract"].includes("Hello Antora 3 fragment!"));
  assert.ok(parts.plainText.includes("Two-Turn Contract"));
});

test("wiki-bridge register emits manifest.json, fragments, and search-chunks", async () => {
  const handlers = new Map();
  const siteFiles = [];
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  register(context, { config: { wikiUrl: "https://wiki.example", injectHybridShell: true } });

  const pageObj = {
    src: { version: "1.0", component: "wiki-demo", module: "ROOT", relative: "architecture.adoc", stem: "architecture" },
    pub: { url: "/wiki-demo/architecture/" },
    out: { path: "wiki-demo/architecture/index.html" },
    asciidoc: { doctitle: "Architecture Overview" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><article class="doc"><h1>Architecture Overview</h1><div class="sect1"><h2 id="two-turn-contract">Two-Turn Contract</h2><div class="sectionbody"><p>Fragment content here.</p></div></div></article></body></html>`),
  };

  handlers.get("pagesComposed")({
    contentCatalog: { getPages: () => [pageObj] },
    playbook: { site: { title: "Demo Docs" } },
  });
  const composed = pageObj.contents.toString("utf8");
  assert.ok(composed.includes("hybrid-docs-strip"));
  assert.ok(composed.includes("sticky-tables.css"));

  handlers.get("beforePublish")({
    contentCatalog: { getPages: () => [pageObj] },
    siteCatalog: { addFile: (f) => siteFiles.push(f) },
    playbook: { site: { title: "Demo Docs", url: "https://docs.example" } },
  });

  const manifestFile = siteFiles.find((f) => f.out.path === "_/wiki-bridge/manifest.json");
  assert.ok(manifestFile);
  const manifest = JSON.parse(manifestFile.contents.toString("utf8"));
  assert.equal(manifest.pages.length, 1);
  assert.equal(manifest.pages[0].coord, "1.0@wiki-demo:ROOT:architecture.adoc");
  assert.ok(manifest.pages[0].sections["two-turn-contract"].includes("Fragment content here."));
});

test("wiki macro resolves existing slugs and enforces strict missing policy", () => {
  const slugMap = new Map([
    ["main_page", { slug: "Main_Page", title: "Main Page", redirectTarget: null }],
  ]);
  let capturedInline = null;
  const mockRegistry = {
    inlineMacro(name, fn) {
      if (name === "wiki") {
        fn.call({
          named() {},
          positionalAttributes() {},
          process(cb) { capturedInline = cb; },
          createInlinePass(_parent, html) { return html; },
        });
      }
    },
    blockMacro() {},
  };
  createWikiMacrosExtension({ wikiUrl: "https://wiki.example", slugMap, missingTargetPolicy: "strict" }).register(mockRegistry);
  const ok = capturedInline({}, "Main_Page", { $positional: ["Home"] });
  assert.ok(ok.includes("https://wiki.example/wiki/Main_Page"));
  assert.ok(ok.includes("Home"));
  assert.throws(() => capturedInline({}, "Nonexistent_Page", {}), /Missing wiki target/);
});
