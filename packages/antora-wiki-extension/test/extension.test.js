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

test("wiki-bridge force-injects top-bar button, site footer entry, and emits manifest.json", async () => {
  const handlers = new Map();
  const siteFiles = [];
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  register(context, {
    config: {
      wikiUrl: "https://wiki.example",
      wikiTitle: "Example Wiki",
      wikiLabel: "Wiki",
    },
  });

  const pageObj = {
    src: { version: "1.0", component: "wiki-demo", module: "ROOT", relative: "architecture.adoc", stem: "architecture" },
    pub: { url: "/wiki-demo/architecture/" },
    out: { path: "wiki-demo/architecture/index.html" },
    asciidoc: { doctitle: "Architecture Overview" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><header><nav class="navbar"><div class="navbar-end valentus-header-actions"><button id="theme-toggle"></button></div></nav></header><article class="doc"><h1>Architecture Overview</h1><footer class="doc-zone doc-zone--footer"></footer></article><footer class="footer"><p>Built with Antora.</p></footer></body></html>`),
  };

  handlers.get("pagesComposed")({
    contentCatalog: { getPages: () => [pageObj] },
    playbook: { site: { title: "Demo Docs" } },
  });
  const composed = pageObj.contents.toString("utf8");
  assert.ok(composed.includes('data-wiki-bridge="navbar"'));
  assert.ok(composed.includes('class="hybrid-switcher hybrid-nav-switcher"'));
  assert.ok(composed.includes('<span class="hybrid-switcher-link is-active" aria-current="page">Docs</span>'));
  assert.ok(composed.includes('<a class="hybrid-switcher-link" href="https://wiki.example/wiki/Main_Page"'));
  assert.ok(composed.includes('data-wiki-bridge="footer"'));
  assert.ok(composed.includes('href="../../_/css/wiki-bridge-chrome.css"'));
  assert.ok(composed.includes('src="../../_/js/sticky-tables.js"'));
  assert.ok(composed.includes("sticky-tables.css"));
  // Must NOT inject into doc-zone footer
  assert.ok(composed.includes('<footer class="doc-zone doc-zone--footer"></footer>'));
  // Must inject cleanly inside site footer
  assert.ok(composed.includes('<footer class="footer">\n  <div class="footer-related hybrid-footer-wiki"'));
  assert.ok(composed.includes("(cooperative docs &harr; wiki bridge)"));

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
});

test("privateDocs mode injects navbar/footer chrome, suppresses manifest export, and blocks publish sync", async () => {
  const handlers = new Map();
  const siteFiles = [];
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  register(context, {
    config: {
      wikiUrl: "https://wiki.devcentr.org",
      wikiTitle: "DevCentr Wiki",
      privateDocs: true,
      syncOnPublish: true,
    },
  });

  const pageObj = {
    src: { version: "1.0", component: "team", module: "ROOT", relative: "index.adoc", stem: "index" },
    pub: { url: "/team/" },
    out: { path: "team/index.html" },
    asciidoc: { doctitle: "Team Home" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><nav class="navbar"><div class="navbar-end"></div></nav><footer class="footer"></footer></body></html>`),
  };

  handlers.get("pagesComposed")({
    contentCatalog: { getPages: () => [pageObj] },
    playbook: { site: { title: "Team Docs" } },
  });
  const composed = pageObj.contents.toString("utf8");
  assert.ok(composed.includes('data-wiki-bridge="navbar"'));
  assert.ok(composed.includes('class="hybrid-switcher hybrid-nav-switcher"'));
  assert.ok(composed.includes('<span class="hybrid-switcher-link is-active" aria-current="page">Docs</span>'));
  assert.ok(composed.includes('<a class="hybrid-switcher-link" href="https://wiki.devcentr.org/wiki/Main_Page"'));
  assert.ok(composed.includes('data-wiki-bridge="footer"'));
  assert.ok(composed.includes("private docs &rarr; public wiki bridge"));
  assert.ok(composed.includes('href="../_/css/wiki-bridge-chrome.css"'));

  handlers.get("beforePublish")({
    contentCatalog: { getPages: () => [pageObj] },
    siteCatalog: { addFile: (f) => siteFiles.push(f) },
    playbook: { site: { title: "Team Docs", url: "https://team.docs.devcentr.org" } },
  });
  assert.equal(siteFiles.length, 0);
});

test("wiki-bridge handles Antora 3 lowercased YAML config keys (wikiurl, wikititle, privatedocs)", () => {
  const handlers = new Map();
  const siteFiles = [];
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  register(context, {
    config: {
      wikiurl: "https://wiki.devcentr.org",
      wikititle: "DevCentr Wiki",
      wikilabel: "Wiki",
      privatedocs: true,
      synconpublish: true,
    },
  });
  const pageObj = {
    src: { version: "1.0", component: "team", module: "ROOT", relative: "index.adoc", stem: "index" },
    pub: { url: "/team/" },
    out: { path: "team/index.html" },
    asciidoc: { doctitle: "Team Home" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><nav class="navbar"><div class="navbar-end"></div></nav><footer class="footer"></footer></body></html>`),
  };
  handlers.get("pagesComposed")({ contentCatalog: { getPages: () => [pageObj] }, playbook: { site: { title: "Team Docs" } } });
  const composed = pageObj.contents.toString("utf8");
  assert.ok(composed.includes("https://wiki.devcentr.org/wiki/Main_Page"));
  assert.ok(composed.includes("DevCentr Wiki"));
  assert.ok(composed.includes("private docs &rarr; public wiki bridge"));
  assert.ok(composed.includes('href="../_/css/wiki-bridge-chrome.css"'));
  handlers.get("beforePublish")({
    contentCatalog: { getPages: () => [pageObj] },
    siteCatalog: { addFile: (f) => siteFiles.push(f) },
    playbook: { site: { title: "Team Docs", url: "https://team.docs.devcentr.org" } },
  });
  assert.equal(siteFiles.length, 0);
});

test("wiki-bridge register.length === 2 matches Antora GeneratorContext dispatch", () => {
  assert.equal(register.length, 2);
  const handlers = new Map();
  const siteFiles = [];
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  const payload = {
    config: {
      wikiurl: "https://wiki.devcentr.org",
      wikititle: "DevCentr Wiki",
      privatedocs: true,
    },
    playbook: {},
  };
  register.length === 1 ? register(context) : register(context, payload);

  const pageObj = {
    src: { version: "1.0", component: "team", module: "ROOT", relative: "index.adoc", stem: "index" },
    pub: { url: "/team/" },
    out: { path: "team/index.html" },
    asciidoc: { doctitle: "Team Home" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><nav class="navbar"><div class="navbar-end"></div></nav><footer class="footer"></footer></body></html>`),
  };
  handlers.get("pagesComposed")({ contentCatalog: { getPages: () => [pageObj] }, playbook: { site: { title: "Team Docs" } } });
  const composed = pageObj.contents.toString("utf8");
  assert.ok(composed.includes("https://wiki.devcentr.org/wiki/Main_Page"));
  assert.ok(composed.includes("private docs &rarr; public wiki bridge"));
  assert.ok(composed.includes('href="../_/css/wiki-bridge-chrome.css"'));
  handlers.get("beforePublish")({
    contentCatalog: { getPages: () => [pageObj] },
    siteCatalog: { addFile: (f) => siteFiles.push(f) },
    playbook: { site: { title: "Team Docs", url: "https://team.docs.devcentr.org" } },
  });
  assert.equal(siteFiles.length, 0);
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

test("wiki-bridge places [Docs | Wiki] switcher after .navbar-brand and supports custom docsLabel", () => {
  const handlers = new Map();
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  register(context, {
    config: {
      wikiUrl: "https://wiki.devcentr.org",
      wikiTitle: "DevCentr Wiki",
      docsLabel: "Handbook",
      wikiLabel: "Wiki",
    },
  });
  const pageObj = {
    src: { version: "1.0", component: "home", module: "ROOT", relative: "index.adoc", stem: "index" },
    pub: { url: "/home/" },
    out: { path: "home/index.html" },
    asciidoc: { doctitle: "Home" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><header><nav class="navbar"><div class="navbar-brand"><div class="brand-inner"><a href="/">Logo</a></div><a href="/">Title</a></div><div class="navbar-end"></div></nav></header><footer class="footer"></footer></body></html>`),
  };
  handlers.get("pagesComposed")({
    contentCatalog: { getPages: () => [pageObj] },
    playbook: { site: { title: "DevCentr Docs" } },
  });
  const composed = pageObj.contents.toString("utf8");
  const brandCloseIdx = composed.indexOf("</a></div>\n      <nav class=\"hybrid-switcher hybrid-nav-switcher\"");
  assert.ok(brandCloseIdx > 0, "expected switcher right after matching closing </div> of .navbar-brand");
  assert.ok(composed.includes('<span class="hybrid-switcher-link is-active" aria-current="page">Handbook</span>'));
  assert.ok(composed.includes('>Wiki</a>'));
  assert.ok(composed.indexOf('data-wiki-bridge="navbar"') < composed.indexOf('class="navbar-end"'));
  assert.ok(composed.includes('href="https://wiki.devcentr.org/wiki/Main_Page?ui=modern"'));
  assert.ok(composed.includes('href="https://wiki.devcentr.org/wiki/Main_Page?ui=classic"'));
});

test("wiki-bridge optional wikiSkin appends ?ui= to navbar Wiki link", () => {
  const handlers = new Map();
  const context = {
    on(event, fn) { handlers.set(event, fn); },
    getLogger() { return { info() {}, warn() {}, error() {} }; },
  };
  register(context, {
    config: {
      wikiUrl: "https://wiki.devcentr.org",
      wikiTitle: "DevCentr Wiki",
      wikiSkin: "classic",
    },
  });
  const pageObj = {
    src: { version: "1.0", component: "home", module: "ROOT", relative: "index.adoc", stem: "index" },
    pub: { url: "/home/" },
    out: { path: "home/index.html" },
    asciidoc: { doctitle: "Home" },
    contents: Buffer.from(`<!DOCTYPE html><html><head></head><body><nav class="navbar"><div class="navbar-brand"><a href="/">Home</a></div><div class="navbar-end"></div></nav><footer class="footer"></footer></body></html>`),
  };
  handlers.get("pagesComposed")({
    contentCatalog: { getPages: () => [pageObj] },
    playbook: { site: { title: "DevCentr Docs" } },
  });
  const composed = pageObj.contents.toString("utf8");
  assert.ok(composed.includes('href="https://wiki.devcentr.org/wiki/Main_Page?ui=classic"'));
  assert.ok(composed.includes('href="https://wiki.devcentr.org/wiki/Main_Page?ui=modern"'));
});
