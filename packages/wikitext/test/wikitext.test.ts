import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeDiff,
  evalExpr,
  extractSection,
  formatAuthorCredit,
  parseAuthorCredit,
  parseTitle,
  parseWikitext,
  renderContent,
  renderDiffTable,
  replaceSection,
  sanitizeHtml,
} from "../src/index.js";

test("parseTitle normalizes namespaces, talk pairs, and slugs", () => {
  const main = parseTitle("main page");
  assert.equal(main.namespace, 0);
  assert.equal(main.fullTitle, "Main page");
  assert.equal(main.slug, "Main_page");
  assert.equal(main.talkTitle, "Talk:Main page");

  const ref = parseTitle("reference:antora_3_matrix#top");
  assert.equal(ref.namespace, 102);
  assert.equal(ref.fullTitle, "Reference:Antora 3 matrix");
  assert.equal(ref.talkTitle, "Reference talk:Antora 3 matrix");
  assert.equal(ref.fragment, "top");

  const img = parseTitle("Image:diagram.svg");
  assert.equal(img.namespace, 6);
  assert.equal(img.fullTitle, "File:Diagram.svg");
});

test("evalExpr computes arithmetic safely without eval", () => {
  assert.equal(evalExpr("2 + 3 * 4"), "14");
  assert.equal(evalExpr("(10 - 2) / 4"), "2");
  assert.equal(evalExpr("2 ^ 5"), "32");
  assert.equal(evalExpr("round 3.7"), "4");
  assert.equal(evalExpr("10 > 5"), "1");
});

test("parseWikitext expands templates, parser functions, and strips noinclude", () => {
  const templates: Record<string, string> = {
    "Template:Badge": '<noinclude>Docs for badge</noinclude><includeonly><span class="hybrid-badge">{{{1|info}}}</span></includeonly>',
    "Template:Greeting": "Hello, {{{name|World}}}! {{#if:{{{vip|}}}|VIP|Member}}",
  };
  const res = parseWikitext("{{Badge|Beta}} {{Greeting|name=Ryan|vip=1}}", {
    title: "Test_Page",
    getTemplate: (t) => templates[t] ?? null,
    pageExists: () => true,
  });
  assert.ok(res.html.includes("hybrid-badge"));
  assert.ok(!res.html.includes("Docs for badge"));
  assert.ok(res.html.includes("Hello, Ryan! VIP"));
  assert.ok(res.templates.includes("Template:Badge"));
});

test("parseWikitext hoists multi-row thead with rowspan for sticky headers", () => {
  const wt = `{| class="wikitable sortable sticky-header"
! rowspan="2" | Extension !! colspan="2" | Support
|-
! Antora 3 !! Antora 4
|-
| facto-stack || Yes || Planned
|}`;
  const res = parseWikitext(wt, { title: "Matrix" });
  assert.ok(res.html.includes('data-sticky-header="true"'));
  assert.ok(res.html.includes("<thead>"));
  assert.ok(res.html.includes("Extension"));
  assert.ok(res.html.includes("Antora 3"));
  assert.ok(res.html.includes("<tbody>"));
  assert.ok(res.html.includes("facto-stack"));
});

test("parseWikitext handles #antora fragment transclusion and [[docs:...]] links", () => {
  const wt = "See [[docs:1.0@home:ROOT:index.adoc|Home Docs]].\n\n{{#antora:1.0@home:ROOT:index.adoc|section=intro}}";
  const res = parseWikitext(wt, {
    title: "Hybrid",
    resolveAntoraDoc: (c) => ({ url: "https://docs.example/home/", title: "Home", missing: false }),
    resolveAntoraFragment: (c, s) => ({
      coord: `${c}#${s}`,
      title: "Home Intro",
      url: "https://docs.example/home/#intro",
      html: "<p>Transcluded fragment body</p>",
    }),
  });
  assert.ok(res.html.includes("mw-antora-link"));
  assert.ok(res.html.includes("Transcluded fragment body"));
  assert.equal(res.antoraRefs.length, 2);
});

test("parseWikitext extracts headings, TOC, references, categories, and redlinks", () => {
  const wt = `Intro with [[Existing]] and [[Missing Page]] and fact.<ref>Source One</ref>
== Section One ==
Text body.
=== Sub ===
More.
== Section Two ==
More.
== Section Three ==
More.
[[Category:Reference]]
<references />`;
  const res = parseWikitext(wt, {
    title: "Guide",
    pageExists: (s) => s === "Existing",
  });
  assert.ok(res.html.includes('class="new"'));
  assert.ok(res.html.includes("Source One"));
  assert.ok(res.html.includes('class="toc"'));
  assert.deepEqual(res.categories, ["Reference"]);
  assert.equal(res.sections.length, 4);
});

test("extractSection and replaceSection support MediaWiki section editing", () => {
  const src = "Lead\n\n== One ==\nAlpha\n\n== Two ==\nBeta\n";
  assert.equal(extractSection(src, 1).trim(), "== One ==\nAlpha");
  const updated = replaceSection(src, 1, "== One ==\nAlpha Updated");
  assert.ok(updated.includes("Alpha Updated"));
  assert.ok(updated.includes("== Two ==\nBeta"));
});

test("sanitizeHtml blocks scripts, event handlers, and javascript URLs", () => {
  const dirty = '<div onclick="alert(1)" style="color:red;background:url(javascript:alert(1))">Safe<script>evil()</script><a href="javascript:alert(2)">Bad</a></div>';
  const clean = sanitizeHtml(dirty);
  assert.ok(!clean.includes("<script"));
  assert.ok(!clean.includes("onclick"));
  assert.ok(!clean.includes("javascript:"));
  assert.ok(clean.includes("Safe"));
});

test("renderContent supports markdown, asciidoc, and json TemplateData", () => {
  const md = renderContent("# Title\n\n> [!NOTE]\n> Hello **world**\n\n| A | B |\n| - | - |\n| 1 | 2 |", "markdown", { title: "Md" });
  assert.ok(md.html.includes("mw-message-box"));
  assert.ok(md.html.includes("<thead>"));

  const adoc = renderContent("== AsciiDoc Heading\n\nNOTE: Works on Edge!\n\n|===\n| Col 1 | Col 2\n| X | Y\n|===", "asciidoc", { title: "Adoc" });
  assert.ok(adoc.html.includes("Works on Edge!"));
  assert.ok(adoc.html.includes("sticky-header"));

  const js = renderContent(JSON.stringify({ params: { name: { label: "Name", description: "Item name", required: true } } }), "json", { title: "Template:Box/doc" });
  assert.ok(js.html.includes("TemplateData Parameters"));
});

test("computeDiff detects changed lines with inline word highlights", () => {
  const rows = computeDiff("alpha beta\nsame", "alpha gamma\nsame");
  assert.equal(rows[0].type, "changed");
  assert.ok(rows[0].leftHtml.includes("<del"));
  assert.ok(rows[0].rightHtml.includes("<ins"));
  assert.equal(rows[1].type, "context");
});

test("parseAuthorCredit and formatAuthorCredit follow page-context 0.8 rules", () => {
  const structured = parseAuthorCredit("name=Ryan Johnson; harness=antigravity; model=gemini-3.5");
  assert.deepEqual(
    { name: structured?.name, harness: structured?.harness, model: structured?.model },
    { name: "Ryan Johnson", harness: "antigravity", model: "gemini-3.5" }
  );
  assert.equal(formatAuthorCredit(structured), "Ryan Johnson, harness antigravity, agent gemini-3.5");

  const legacy = parseAuthorCredit("Claude on behalf of Ryan Johnson");
  assert.equal(legacy?.name, "Ryan Johnson");
  assert.equal(legacy?.harness, undefined);
  assert.equal(legacy?.model, undefined);
  assert.equal(formatAuthorCredit(legacy), "Ryan Johnson via Claude");

  const plain = parseAuthorCredit("Ryan Johnson");
  assert.equal(formatAuthorCredit(plain), "Ryan Johnson");
});

test("renderContent extracts metadata from AsciiDoc, Markdown, and Wikitext without bogus AsciiDoc category", () => {
  const adoc = renderContent(
    `:description: Agent protocol guide
:page-audience: Developers integrating tools
:page-usage-context: Evaluating MCP vs CLI
:page-status: living
:page-diataxis: reference
:page-doc-type: comparison
:page-keywords: mcp, cli, agents
:page-orig-author: name=Ryan Johnson; harness=antigravity; model=gemini-3.5
:page-last-author: name=Ryan Johnson; harness=cursor; model=claude-4.5
:page-created: 2026-12-01

= Protocols

* Categories: \`Tooling\`, \`Reference\``,
    "asciidoc",
    { title: "Protocols" }
  );
  assert.equal(adoc.metadata?.description, "Agent protocol guide");
  assert.equal(adoc.metadata?.audience, "Developers integrating tools");
  assert.equal(adoc.metadata?.usageContext, "Evaluating MCP vs CLI");
  assert.equal(adoc.metadata?.status, "living");
  assert.equal(adoc.metadata?.diataxis, "reference");
  assert.equal(adoc.metadata?.docType, "comparison");
  assert.deepEqual(adoc.metadata?.keywords, ["mcp", "cli", "agents"]);
  assert.equal(adoc.metadata?.origAuthor?.harness, "antigravity");
  assert.equal(adoc.metadata?.lastAuthor?.model, "claude-4.5");
  assert.deepEqual(adoc.categories, ["Tooling", "Reference"]);
  assert.ok(!adoc.categories.includes("AsciiDoc"));

  const md = renderContent(
    `---
description: Markdown frontmatter test
audience: Maintainers
keywords: [wiki, markdown]
categories: [Guides]
---
# Heading

Body paragraph.`,
    "markdown",
    { title: "MD Meta" }
  );
  assert.equal(md.metadata?.description, "Markdown frontmatter test");
  assert.equal(md.metadata?.audience, "Maintainers");
  assert.deepEqual(md.metadata?.keywords, ["wiki", "markdown"]);
  assert.deepEqual(md.categories, ["Guides"]);
  assert.ok(!md.html.includes("description: Markdown frontmatter test"));

  const wt = renderContent(
    `{{Page_meta|description=Wikitext meta|audience=Stewards|keywords=alpha, beta}}
== Section ==
Hello`,
    "wikitext",
    { title: "WT Meta" }
  );
  assert.equal(wt.metadata?.description, "Wikitext meta");
  assert.equal(wt.metadata?.audience, "Stewards");
  assert.deepEqual(wt.metadata?.keywords, ["alpha", "beta"]);
  assert.ok(!wt.html.includes("Page_meta"));
});

test("renderContent renders CentrMark (.cmk) SDL frontmatter, directives, blockquotes, and semantic links", () => {
  const cmk = `---
description "CentrMark spec note"
audience "Wiki authors"
usage_context "Evaluating .cmk markup"
status "living"
keywords "centrmark", "cmk", "directives"
categories "Markup", "Specs"
author {
  name "Ryan Johnson"
  harness "antigravity"
  model "gemini-3.5"
}
---
::: set project="GraphWiki"

:: toc

# Overview

## Details

Welcome to \${project} with @badge[color="green"](Beta) and @mention[user="ryan"].

See [[Target_Page | Target Link]] and [[https://example.org | Example]].

((
Outer quote
((
Nested quote
))
))

::: warning [title="Watch out"]
Use matching colon fences.
:::

:::: tabs [sync="os"]
::: tab [label="Windows"]
\`\`\`powershell
echo hi
\`\`\`
:::
::::

::: checklist [type="progress"]
[x] SDL frontmatter
[/] WASM parser
[-] Blocked item
:::

::: lang kdl
node "value"
:::`;

  const res = renderContent(cmk, "centrmark", {
    title: "CMK Demo",
    pageExists: (s) => s === "Target_Page",
  });
  assert.equal(res.metadata?.description, "CentrMark spec note");
  assert.equal(res.metadata?.audience, "Wiki authors");
  assert.equal(res.metadata?.origAuthor?.harness, "antigravity");
  assert.equal(res.metadata?.origAuthor?.model, "gemini-3.5");
  assert.deepEqual(res.metadata?.keywords, ["centrmark", "cmk", "directives"]);
  assert.deepEqual(res.categories, ["Markup", "Specs"]);
  assert.ok(res.html.includes("GraphWiki"));
  assert.ok(res.html.includes("cmk-badge"));
  assert.ok(res.html.includes("cmk-mention"));
  assert.ok(res.html.includes("cmk-semantic-link"));
  assert.ok(res.html.includes("cmk-blockquote"));
  assert.ok(res.html.includes("cmk-admonition-warning"));
  assert.ok(res.html.includes("cmk-tabs"));
  assert.ok(res.html.includes("cmk-check-done"));
  assert.ok(res.html.includes("cmk-check-in-progress"));
  assert.ok(res.html.includes("cmk-lang-island"));
  assert.ok(res.html.includes("cmk-toc"));
});

test("Infobox_software renders cleanly without trailing braces and parses external links", () => {
  const tpl = `<noinclude>Software infobox.</noinclude><includeonly><table class="infobox"><caption class="infobox-title">{{{name|}}}</caption><tbody>{{#if:{{{developer|}}}|<tr><th>Developer</th><td>{{{developer}}}</td></tr>}}{{#if:{{{website|}}}|<tr><th>Website</th><td>{{{website}}}</td></tr>}}</tbody></table></includeonly>`;
  const src = `{{Infobox_software\n|name=Antora Supplemental Wiki\n|developer=Ryan Johnson\n|website=[https://wiki.antora-supplemental.org wiki.antora-supplemental.org]\n}}`;
  const res = parseWikitext(src, {
    title: "Main_Page",
    getTemplate: (t) => (t === "Template:Infobox software" ? tpl : null),
  });
  assert.ok(res.html.includes('<caption class="infobox-title">Antora Supplemental Wiki</caption>'));
  assert.ok(!res.html.includes("}}"));
  assert.ok(res.html.includes('<a class="external" href="https://wiki.antora-supplemental.org"'));
});

test("renderDiffTable wraps mw-diff in mw-table-wrap for server-side horizontal scroll", () => {
  const rows = computeDiff("old line", "new line");
  const html = renderDiffTable(rows);
  assert.ok(html.startsWith('<div class="mw-table-wrap"><table class="mw-diff"'));
  assert.ok(html.endsWith("</table></div>"));
});
