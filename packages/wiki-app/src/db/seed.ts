import type { ContentModel } from "@antora-supplemental/wikitext-engine";
import type { WikiRepository } from "./repository.js";

interface SeedEntry {
  title: string;
  contentModel?: ContentModel;
  content: string;
  summary: string;
}

const TEMPLATES: SeedEntry[] = [
  {
    title: "Template:Ambox",
    summary: "Seed authentic Wikipedia article message box template",
    content: `<noinclude>Article message box (ambox). Params: <code>type</code> (notice, warning, content, speedy, success), <code>title</code>, <code>text</code>.</noinclude><includeonly><div class="ambox ambox-{{{type|notice}}}"><div class="ambox-title">{{{title|Note}}}</div><p>{{{text|{{{1|}}}}}}</p></div></includeonly>`,
  },
  {
    title: "Template:Notice",
    summary: "Seed Notice message box template",
    content: `<noinclude>Inline notice box.</noinclude><includeonly><div class="ambox ambox-notice"><div class="ambox-title">{{{title|Notice}}}</div><p>{{{1|{{{text|}}}}}}</p></div></includeonly>`,
  },
  {
    title: "Template:Warning",
    summary: "Seed Warning message box template",
    content: `<noinclude>Warning message box.</noinclude><includeonly><div class="ambox ambox-warning"><div class="ambox-title">{{{title|Warning}}}</div><p>{{{1|{{{text|}}}}}}</p></div></includeonly>`,
  },
  {
    title: "Template:Stub",
    summary: "Seed Stub banner template",
    content: `<noinclude>Marks a short reference article needing expansion.</noinclude><includeonly><div class="ambox ambox-content"><div class="ambox-title">Reference Stub</div><p>This {{{1|page}}} is a stub. You can help DevCentr by expanding it directly or via the <code>antora-wiki</code> CLI.</p></div>[[Category:Stubs]]</includeonly>`,
  },
  {
    title: "Template:Outdated",
    summary: "Seed Outdated banner template",
    content: `<noinclude>Marks content that may lag behind current Antora/package releases.</noinclude><includeonly><div class="ambox ambox-warning"><div class="ambox-title">Potentially outdated</div><p>{{{1|This reference article may need updating against the latest Antora 3 docs manifest.}}}</p></div>[[Category:Needs update]]</includeonly>`,
  },
  {
    title: "Template:Docs_moved",
    summary: "Seed Docs-offload bridge banner",
    content: `<noinclude>Banner indicating reference material offloaded from static Antora docs.</noinclude><includeonly><div class="ambox ambox-notice"><div class="ambox-title">Offloaded from Antora 3 Docs</div><p>This living reference page was moved from static Git-backed docs for faster hand-editing and agent updates. Canonical spec: {{#if:{{{coord|}}}|[[docs:{{{coord}}}|{{{label|{{{coord}}}}}}]]|Antora Docs}}.</p></div>[[Category:Hybrid Bridge]]</includeonly>`,
  },
  {
    title: "Template:Hatnote",
    summary: "Seed Hatnote template",
    content: `<noinclude>Disambiguation / context line placed above article lead.</noinclude><includeonly><div class="hatnote">{{{1|}}}</div></includeonly>`,
  },
  {
    title: "Template:Main",
    summary: "Seed Main article hatnote template",
    content: `<noinclude>Points to a main article for a section.</noinclude><includeonly><div class="hatnote">Main article: [[{{{1|Main_Page}}}]]</div></includeonly>`,
  },
  {
    title: "Template:See_also",
    summary: "Seed See also hatnote template",
    content: `<noinclude>Points to related articles.</noinclude><includeonly><div class="hatnote">See also: [[{{{1|}}}]]{{#if:{{{2|}}}| and [[{{{2}}}]]}}</div></includeonly>`,
  },
  {
    title: "Template:Distinguish",
    summary: "Seed Distinguish hatnote template",
    content: `<noinclude>Disambiguates similarly named concepts.</noinclude><includeonly><div class="hatnote">Not to be confused with [[{{{1|}}}]].</div></includeonly>`,
  },
  {
    title: "Template:Infobox",
    summary: "Seed base Infobox template",
    content: `<noinclude>Right-floated MediaWiki-style Infobox card.</noinclude><includeonly><table class="infobox"><caption class="infobox-title">{{{title|{{{name|}}}}}}</caption><tbody>{{#if:{{{subtitle|}}}|<tr><td colspan="2" class="infobox-header">{{{subtitle}}}</td></tr>}}{{#if:{{{label1|}}}|<tr><th>{{{label1}}}</th><td>{{{data1|}}}</td></tr>}}{{#if:{{{label2|}}}|<tr><th>{{{label2}}}</th><td>{{{data2|}}}</td></tr>}}{{#if:{{{label3|}}}|<tr><th>{{{label3}}}</th><td>{{{data3|}}}</td></tr>}}{{#if:{{{label4|}}}|<tr><th>{{{label4}}}</th><td>{{{data4|}}}</td></tr>}}{{#if:{{{label5|}}}|<tr><th>{{{label5}}}</th><td>{{{data5|}}}</td></tr>}}{{#if:{{{label6|}}}|<tr><th>{{{label6}}}</th><td>{{{data6|}}}</td></tr>}}</tbody></table></includeonly>`,
  },
  {
    title: "Template:Infobox_software",
    summary: "Seed Infobox software template",
    content: `<noinclude>Wikipedia-style software project infobox.</noinclude><includeonly><table class="infobox"><caption class="infobox-title">{{{name|}}}</caption><tbody>{{#if:{{{developer|}}}|<tr><th>Developer</th><td>{{{developer}}}</td></tr>}}{{#if:{{{version|}}}|<tr><th>Latest release</th><td>{{{version}}}</td></tr>}}{{#if:{{{runtime|}}}|<tr><th>Runtime</th><td>{{{runtime}}}</td></tr>}}{{#if:{{{storage|}}}|<tr><th>Storage</th><td>{{{storage}}}</td></tr>}}{{#if:{{{license|}}}|<tr><th>License</th><td>{{{license}}}</td></tr>}}{{#if:{{{repo|}}}|<tr><th>Repository</th><td>{{{repo}}}</td></tr>}}{{#if:{{{website|}}}|<tr><th>Website</th><td>{{{website}}}</td></tr>}}</tbody></table></includeonly>`,
  },
  {
    title: "Template:Infobox_extension",
    summary: "Seed Infobox Antora extension template",
    content: `<noinclude>Infobox for Antora 3 extensions.</noinclude><includeonly><table class="infobox"><caption class="infobox-title">{{{name|{{PAGENAME}}}}}</caption><tbody><tr><th>Layer</th><td>{{{layer|bolt-on}}}</td></tr><tr><th>Antora compat</th><td>{{{antora|^3.1.0}}}</td></tr>{{#if:{{{hooks|}}}|<tr><th>Lifecycle hooks</th><td>{{{hooks}}}</td></tr>}}{{#if:{{{package|}}}|<tr><th>Package</th><td><code>{{{package}}}</code></td></tr>}}{{#if:{{{license|}}}|<tr><th>License</th><td>{{{license}}}</td></tr>}}</tbody></table></includeonly>`,
  },
  {
    title: "Template:Infobox_CLI",
    summary: "Seed Infobox CLI tool template",
    content: `<noinclude>Infobox for FreeCLI-aligned command-line tools.</noinclude><includeonly><table class="infobox"><caption class="infobox-title">{{{name|{{PAGENAME}}}}}</caption><tbody><tr><th>Binary</th><td><code>{{{bin|antora-wiki}}}</code></td></tr>{{#if:{{{flags|}}}|<tr><th>Output flags</th><td>{{{flags}}}</td></tr>}}{{#if:{{{auth|}}}|<tr><th>Auth</th><td>{{{auth}}}</td></tr>}}</tbody></table></includeonly>`,
  },
  {
    title: "Template:Infobox_API",
    summary: "Seed Infobox API endpoint template",
    content: `<noinclude>Infobox for REST or Action API endpoints.</noinclude><includeonly><table class="infobox"><caption class="infobox-title">{{{name|{{PAGENAME}}}}}</caption><tbody><tr><th>Method</th><td><code>{{{method|GET}}}</code></td></tr><tr><th>Path</th><td><code>{{{path|/api/v1/}}}</code></td></tr><tr><th>Auth</th><td>{{{auth|Optional / Bearer}}}</td></tr></tbody></table></includeonly>`,
  },
  {
    title: "Template:Navbox",
    summary: "Seed Navbox footer navigation template",
    content: `<noinclude>MediaWiki bottom navigation box.</noinclude><includeonly><div class="navbox"><div class="navbox-title">{{{title|Navigation}}}</div><div class="navbox-body">{{{list1|{{{1|}}}}}}</div></div></includeonly>`,
  },
  {
    title: "Template:Reflist",
    summary: "Seed Reflist footnote block template",
    content: `<noinclude>Renders page citations collected via <code>&lt;ref&gt;</code> tags.</noinclude><includeonly><div class="reflist"><references /></div></includeonly>`,
  },
  {
    title: "Template:Cite_web",
    summary: "Seed Cite web citation template",
    content: `<noinclude>Formats a web citation inside <code>&lt;ref&gt;</code>.</noinclude><includeonly>[{{{url|}}} {{{title|Untitled}}}]. {{#if:{{{publisher|}}}|{{{publisher}}}. }}{{#if:{{{date|}}}|({{{date}}}).}}</includeonly>`,
  },
  {
    title: "Template:Cite_docs",
    summary: "Seed Cite Antora docs template",
    content: `<noinclude>Cites an Antora 3 documentation coordinate.</noinclude><includeonly>[[docs:{{{coord|}}}|{{{title|{{{coord|Antora Docs}}}}}}]] (Antora 3 docs manifest).</includeonly>`,
  },
  {
    title: "Template:Code",
    summary: "Seed inline code wrapper template",
    content: `<noinclude>Inline monospace code tag.</noinclude><includeonly><code>{{{1|}}}</code></includeonly>`,
  },
  {
    title: "Template:Kbd",
    summary: "Seed keyboard keycap template",
    content: `<noinclude>Formats a keyboard shortcut key.</noinclude><includeonly><kbd>{{{1|}}}</kbd></includeonly>`,
  },
  {
    title: "Template:Badge",
    summary: "Seed status pill badge template",
    content: `<noinclude>Status badge pill. Kinds: live, docs, warn, danger, neutral.</noinclude><includeonly><span class="hybrid-badge hybrid-badge-{{{kind|neutral}}}">{{{1|Info}}}</span></includeonly>`,
  },
  {
    title: "Template:Version",
    summary: "Seed version tag badge template",
    content: `<noinclude>Compact version pill.</noinclude><includeonly><span class="hybrid-badge hybrid-badge-neutral">v{{{1|0.1.0}}}</span></includeonly>`,
  },
  {
    title: "Template:Collapse_top",
    summary: "Seed collapsible block start template",
    content: `<noinclude>Starts a collapsible MediaWiki section. Close with {{Collapse_bottom}}.</noinclude><includeonly><div class="mw-collapsible"><div class="mw-collapsible-header" data-mw-collapse-toggle="1"><span>{{{1|Details}}}</span><button type="button" class="mw-collapsible-toggle">[hide]</button></div><div class="mw-collapsible-content">\n</includeonly>`,
  },
  {
    title: "Template:Collapse_bottom",
    summary: "Seed collapsible block end template",
    content: `<noinclude>Ends a collapsible MediaWiki section.</noinclude><includeonly>\n</div></div></includeonly>`,
  },
  {
    title: "Template:Sticky_header",
    summary: "Seed sticky header notice template",
    content: `<noinclude>Equivalent to Wikipedia's {{sticky header}} — note that sticky table headers are enabled natively on all wikitables in Antora Wiki.</noinclude><includeonly><div class="ambox ambox-success"><div class="ambox-title">Sticky Table Headers Active</div><p>Native CSS + multi-row overflow-safe sticky headers (T42763 patch) are enabled automatically for tables on this page.</p></div></includeonly>`,
  },
  {
    title: "Template:Antora_fragment",
    summary: "Seed Antora fragment embed helper template",
    content: `<noinclude>Embeds a live fragment from the active Antora 3 manifest.</noinclude><includeonly>{{#antora:{{{coord|}}}|section={{{section|}}}}}</includeonly>`,
  },
  {
    title: "Template:Antora_sync_box",
    summary: "Seed Antora sync status box template",
    content: `<noinclude>Displays Antora bridge overview box.</noinclude><includeonly><div class="ambox ambox-notice"><div class="ambox-title">Hybrid Antora 3 Bridge</div><p>Total live wiki pages: <strong>{{NUMBEROFPAGES}}</strong> &middot; Articles: <strong>{{NUMBEROFARTICLES}}</strong> &middot; See [[Special:AntoraBridge]] for manifest health &amp; drift checks.</p></div></includeonly>`,
  },
  {
    title: "Template:Hybrid_navbox",
    summary: "Seed shared Hybrid Wiki navbox",
    content: `<noinclude>Bottom navigation bar for core Antora Wiki pages.</noinclude><includeonly><div class="navbox"><div class="navbox-title">Antora Supplemental &amp; DevCentr Hybrid Wiki</div><div class="navbox-body">[[Main_Page|Main Page]] &middot; [[Reference:Antora_3_Extensions_Matrix|Extensions Matrix]] &middot; [[Reference:Wikitext_Formatting_Guide|Wikitext Guide]] &middot; [[DevCentr:Antora_Hybrid_Architecture|Hybrid Architecture]] &middot; [[Project:MediaWiki_Sticky_Headers_Patch|Sticky Headers Patch]] &middot; [[Guide:API_and_Agent_Automation|API &amp; CLI]] &middot; [[Reference:AsciiDoc_in_Wiki|AsciiDoc Demo]] &middot; [[Special:AntoraBridge|Antora Bridge]] &middot; [[Special:Settings|Settings &amp; Backup]]</div></div></includeonly>`,
  },
];

const EXTENSIONS_ROWS: Array<[string, string, string, string, string, string]> = [
  ["@antora-supplemental/facto-stack", "compose", "0.5.18", "register, contentClassified, sitePublished", "valentus-layout-markup@4", "Stable"],
  ["@antora-supplemental/wiki-bridge", "bolt-on", "0.1.0", "playbookBuilt, uiLoaded, beforePublish, pagesComposed, sitePublished", "hybrid-shell@0.1", "New"],
  ["@antora-supplemental/valentus-theme", "theme", "4.3.10", "uiLoaded", "valentus-layout-markup@4", "Stable"],
  ["@antora-supplemental/color-scheme", "mechanism", "0.5.3", "uiLoaded, beforePublish", "color-scheme-tokens@0.5", "Stable"],
  ["@antora-supplemental/light-dark-mode", "mechanism", "0.1.5", "uiLoaded", "light-dark-slots@0.1", "Stable"],
  ["@antora-supplemental/ui-bus", "mechanism", "0.1.0", "uiLoaded", "ui-bus@0.1", "Stable"],
  ["@antora-supplemental/soft-nav", "mechanism", "0.2.7", "uiLoaded", "soft-nav@0.2", "Stable"],
  ["@antora-supplemental/page-state", "mechanism", "0.1.0", "uiLoaded", "page-state@0.1", "Stable"],
  ["@antora-supplemental/chassis-compose", "compose", "0.2.0", "uiLoaded", "ui-chassis@0.2", "Stable"],
  ["@antora-supplemental/brand-placeholder", "mechanism", "0.1.0", "uiLoaded", "brand-slots@0.1", "Stable"],
  ["@antora-supplemental/content-viewport", "mechanism", "0.1.0", "uiLoaded", "table-scroll@0.1", "Stable"],
  ["@antora-supplemental/contrast-check", "diagnostics", "0.5.0", "sitePublished", "wcag-aa", "Stable"],
  ["@antora-supplemental/antora-search-chat", "bolt-on", "0.1.27", "uiLoaded, beforePublish", "lunr-extension", "Stable"],
  ["@antora/lunr-extension", "search", "1.0.0-alpha.13", "documentsConverted, beforePublish", "lunr-index", "Stable"],
  ["@antora-supplemental/incremental", "build", "0.1.0", "contentAggregated, beforePublish", "incremental-cache", "Stable"],
  ["@antora-supplemental/antora-local-content-sources", "build", "0.2.12", "playbookBuilt", "local-hive", "Stable"],
  ["@antora-supplemental/build-stack", "bolt-on", "0.2.0", "playbookBuilt, beforePublish", "footer-stack", "Stable"],
  ["@antora-supplemental/extension-lister", "bolt-on", "0.1.0", "playbookBuilt, uiLoaded", "footer-packages", "Stable"],
  ["@antora-supplemental/site-nav-tree", "navigation", "0.6.18", "navigationBuilt", "multi-component-nav", "Stable"],
  ["@antora-supplemental/nav-typology", "navigation", "0.1.13", "navigationBuilt", "typology-buckets", "Stable"],
  ["@antora-supplemental/nav-typology-diataxis", "navigation", "0.1.0", "navigationBuilt", "diataxis-preset", "Stable"],
  ["@antora-supplemental/soft-nav-page-toc", "navigation", "0.1.10", "uiLoaded", "soft-nav@0.2", "Stable"],
  ["@antora-supplemental/unversioned-component-urls", "routing", "2.1.2", "contentClassified", "selector-urls", "Stable"],
  ["@antora-supplemental/article-zones", "layout", "0.1.1", "pagesComposed", "zone-slots", "Stable"],
  ["@antora-supplemental/page-edit", "bolt-on", "0.3.3", "pagesComposed", "source-actions", "Stable"],
  ["@antora-supplemental/page-context", "metadata", "0.8.0", "asciidoc, pagesComposed", "keyword-pages", "Stable"],
  ["@antora-supplemental/related-docs", "metadata", "0.1.0", "pagesComposed", "cross-links", "Stable"],
  ["@antora-supplemental/glossary", "content", "0.3.0", "contentClassified, pagesComposed", "glossary-terms", "Stable"],
  ["@antora-supplemental/changelog-aggregator", "content", "0.1.2", "contentClassified", "changelog-feed", "Stable"],
  ["@antora-supplemental/link-registry", "diagnostics", "0.1.1", "contentClassified, documentsConverted, beforePublish", "url-attrs", "Stable"],
  ["@antora-supplemental/link-validator", "diagnostics", "0.2.3", "sitePublished", "external-links", "Stable"],
  ["@antora-supplemental/linkinator", "diagnostics", "0.1.14", "sitePublished", "broken-links", "Stable"],
  ["@antora-supplemental/orphan-finder", "diagnostics", "0.1.1", "beforePublish", "orphan-pages", "Stable"],
  ["@antora-supplemental/nav-drift", "diagnostics", "0.1.2", "CLI / CI", "nav-audit", "Stable"],
  ["@antora-supplemental/stale-page", "diagnostics", "0.1.1", "CLI / CI", "freshness-audit", "Stable"],
  ["@antora-supplemental/playbook-pin-auditor", "diagnostics", "0.1.1", "CLI / CI", "dep-pins", "Stable"],
  ["@antora-supplemental/deep-link-contracts", "diagnostics", "0.1.1", "CLI / CI", "anchor-contracts", "Stable"],
  ["@antora-supplemental/mermaid-client", "diagrams", "0.2.2", "uiLoaded, pagesComposed", "mermaid-runtime", "Stable"],
  ["@antora-supplemental/diagram-lightbox", "diagrams", "0.2.2", "uiLoaded, pagesComposed", "svg-lightbox", "Stable"],
  ["@antora-supplemental/asciidoctor-emoji-literals", "asciidoc", "0.1.0", "asciidoc", "emoji-map", "Stable"],
  ["@antora-supplemental/triage-ux-kit", "diagnostics", "0.1.0", "CLI / UI", "report-ux", "Stable"],
  ["@antora-supplemental/antora-live", "experimental", "0.0.0", "design-stage", "crdt-asciidoc", "P0"],
  ["@antora-supplemental/antora-solidstart", "experimental", "0.1.0", "compile:start, page:html", "manifest-v2", "Spike"],
  ["@antora-supplemental/architexture-theme", "theme", "2.0.0", "uiLoaded", "default-ui-markup@2", "Stable"],
  ["@antora-supplemental/skittles-theme", "theme", "1.2.0", "uiLoaded", "color-scheme-tokens@0.5", "Stable"],
];

function buildExtensionsMatrixWikitext(): string {
  const rows = EXTENSIONS_ROWS.map(
    ([pkg, layer, ver, hooks, contract, status]) =>
      `|-\n| <code>${pkg}</code> || ${layer} || ${ver} || ${hooks} || <code>${contract}</code> || {{Badge|kind=${status === "New" ? "live" : status === "Stable" ? "docs" : "warn"}|${status}}}`
  ).join("\n");

  return `{{Docs_moved|coord=1.0@wiki-demo:ROOT:extensions-reference.adoc|label=Antora Extensions Reference}}
{{Sticky_header}}

This reference catalog lists the real '''Antora 3''' extensions, themes, chassis modules, and diagnostic tools across the <code>antora-supplemental</code> ecosystem. Scroll down through all 45 entries to test '''native overflow-safe sticky table headers''' — and click any column header to sort!

{| class="wikitable sortable sticky-header"
|+ Antora 3 Supplemental Ecosystem Matrix (${EXTENSIONS_ROWS.length} packages)
! Package !! Layer !! Version !! Lifecycle Hooks !! Primary Contract !! Status
${rows}
|}

== Why this lives in the Wiki ==
Reference matrices like this change frequently as new extensions release, patches land, or contracts evolve. Storing them in the live D1-backed wiki lets humans and agents update rows via the browser editor, REST API, or <code>antora-wiki</code> CLI in milliseconds, while scheduled Git backups preserve versioned snapshots.

{{Hybrid_navbox}}
[[Category:Reference]]
[[Category:Antora]]`;
}

const PAGES: SeedEntry[] = [
  {
    title: "Main_Page",
    summary: "Seed Hybrid Antora + MediaWiki portal main page",
    content: `{{Infobox_software
|name=Antora Supplemental Wiki
|developer=Ryan Johnson / antora-supplemental
|version=0.1.0
|runtime=Cloudflare Workers + Node 24
|storage=Cloudflare D1 (SQLite FTS5) + Scheduled Git Backup
|license=MPL-2.0
|website=[https://wiki.antora-supplemental.org wiki.antora-supplemental.org]
}}

'''Welcome to the Antora Supplemental Hybrid Wiki''' — a MediaWiki Vector 2022–styled living reference platform tightly coupled to '''Antora 3''' and <code>@antora-supplemental/facto-stack</code>.

Versioned normative specs stay deterministic inside Git-backed Antora builds, while fast-moving reference tables, templates, architecture notes, and agent-edited catalogs live right here in sub-20ms SQLite/D1 storage with scheduled daily or weekly Git backups.

{{Antora_sync_box}}

<div class="mw-portal-grid">
<div class="mw-portal-box">
<h3>Core Reference</h3>
<ul>
<li>[[Reference:Antora_3_Extensions_Matrix|Antora 3 Extensions Matrix]] (45-row sortable sticky table)</li>
<li>[[Reference:Wikitext_Formatting_Guide|Wikitext Formatting Guide]] (Full syntax showcase)</li>
<li>[[Reference:AsciiDoc_in_Wiki|AsciiDoc in the Wiki]] (Native <code>.adoc</code> content model)</li>
<li>[[Help:Contents|Help &amp; Templates Index]]</li>
</ul>
</div>
<div class="mw-portal-box">
<h3>Hybrid Architecture &amp; API</h3>
<ul>
<li>[[DevCentr:Antora_Hybrid_Architecture|Two-Turn Antora Hybrid Architecture]]</li>
<li>[[Guide:API_and_Agent_Automation|REST API, Action API &amp; CLI]] (Markdown model)</li>
<li>[[Special:AntoraBridge|Antora Bridge &amp; Drift Queue]]</li>
<li>[[Special:ApiSandbox|Interactive API Sandbox]]</li>
</ul>
</div>
<div class="mw-portal-box">
<h3>Sticky Headers &amp; Settings</h3>
<ul>
<li>[[Project:MediaWiki_Sticky_Headers_Patch|Upstream MediaWiki Sticky Headers Patch (T42763)]]</li>
<li>[[Special:Settings|Wiki Settings &amp; Git Backup Schedule]]</li>
<li>[[Special:RecentChanges|Recent Changes]] &middot; [[Special:AllPages|All Pages &amp; Tree]]</li>
<li>[[Talk:Main_Page|Talk:Main Page]]</li>
</ul>
</div>
</div>

== Key Hybrid Capabilities ==
* '''Full MediaWiki data model:''' Namespaces (<code>Main</code>, <code>Talk</code>, <code>Template</code>, <code>Category</code>, <code>Reference</code>, <code>Guide</code>, <code>Docs</code>, <code>File</code>, <code>Special</code>), immutable revisions, diffs, backlinks, wanted/orphaned pages, redlinks, and section editing.
* '''Multi-format content models:''' Author pages in '''Wikitext''', '''Markdown''', '''AsciiDoc''', '''JSON''' (with TemplateData table previews), '''CSS''', or plain code.
* '''Native sticky table headers:''' Enabled across wikitables, multi-row <code>colspan</code>/<code>rowspan</code> headers, sortable tables, and wide horizontally-scrolling tables — plus a verified upstream MediaWiki patchset.
* '''Fast DB storage + Git as backup:''' Cloudflare D1 + FTS5 serves reads and mutations directly. Configure '''Off / Daily / Weekly''' automated atomic GitHub backups in [[Special:Settings|Settings]].
* '''Agent &amp; CLI ready:''' Full <code>/api/v1/*</code> REST API, MediaWiki-compatible <code>/w/api.php</code>, WebMCP (<code>document.modelContext</code>) tools, and the <code>antora-wiki</code> CLI.

{{Hybrid_navbox}}
[[Category:Reference]]
[[Category:Antora]]`,
  },
  {
    title: "Reference:Antora_3_Extensions_Matrix",
    summary: "Seed 45-row sortable sticky-header extensions matrix",
    content: buildExtensionsMatrixWikitext(),
  },
  {
    title: "Reference:Wikitext_Formatting_Guide",
    summary: "Seed comprehensive MediaWiki formatting showcase",
    content: `{{Hatnote|This page exercises almost all MediaWiki formatting features supported natively by <code>@antora-supplemental/wikitext-engine</code>.}}
{{Infobox
|title=Wikitext Engine
|subtitle=Zero-dep Edge Parser
|label1=Syntax|data1=MediaWiki + Extensions
|label2=Templates|data2=Recursive + Parser Functions
|label3=Security|data3=Strict HTML/CSS Sanitizer
|label4=Math|data4=Safe <code>#expr:</code> evaluator
|label5=Bridge|data5=<code>&#123;&#123;#antora:...&#125;&#125;</code>
|label6=Page Name|data6={{PAGENAME}}
}}

This guide demonstrates '''bold''', ''italic'', '''''bold italic''''', <code>inline code</code>, {{Kbd|Ctrl+K}}, [[Main_Page|internal links]], [[This_Page_Does_Not_Exist|redlinks]], [https://www.mediawiki.org external links], and citations.<ref>{{Cite_web|url=https://www.mediawiki.org/wiki/Help:Formatting|title=MediaWiki Help:Formatting|publisher=MediaWiki.org}}</ref>

== Multi-row Sticky Table (colspan & rowspan) ==
Notice how both header rows dock seamlessly beneath the top bar while keeping crisp borders:

{| class="wikitable sticky-header sortable"
|+ Parser Feature Support Matrix
! rowspan="2" | Feature !! colspan="2" | Engine Support !! rowspan="2" | Notes
|-
! Wikitext !! Markdown / AsciiDoc
|-
| Headings &amp; Auto-TOC || Full || Full || Includes <code>[edit]</code> section editing on wikitext
|-
| Templates &amp; <code>&lt;noinclude&gt;</code> || Full || Planned || Max depth 16, expansion budget 300
|-
| Parser Functions || Full || — || <code>#if</code>, <code>#ifeq</code>, <code>#switch</code>, <code>#expr</code>, <code>#ifexist</code>, <code>#antora</code>
|-
| Sticky Table Headers || Native || Native || Multi-row <code>thead</code> + inset border shadow
|-
| Citations (<code>&lt;ref&gt;</code>) || Full || Footnotes || Named refs deduplicated automatically
|-
| Antora Cross-links || Full || Full || <code>&#91;&#91;docs:coord&#93;&#93;</code> &amp; <code>&#123;&#123;#antora:coord&#125;&#125;</code>
|-
| Redlinks &amp; Backlinks || Full || Full || Indexed on every save in <code>pagelinks</code>
|-
| Revisions &amp; Diffs || Full || Full || LCS line + inline word highlighting
|}

== Parser Functions &amp; Magic Words ==
* '''Page title:''' <code>{{FULLPAGENAME}}</code>
* '''Arithmetic (<code>#expr:</code>):''' <code>2 + 3 * 14</code> = '''{{#expr:2 + 3 * 14}}'''
* '''Conditional (<code>#if:</code>):''' {{#if:yes|Branch A executed|Branch B}}
* '''Switch (<code>#switch:</code>):''' {{#switch:d1|d1=Cloudflare D1 SQLite|#default=Other}}
* '''Site stats:''' {{NUMBEROFPAGES}} total pages, {{NUMBEROFARTICLES}} articles
* '''Current UTC year:''' {{CURRENTYEAR}}

== Syntax Highlighting ==
<syntaxhighlight lang="typescript">
import { parseWikitext } from "@antora-supplemental/wikitext-engine";

const rendered = parseWikitext("== Hello ==\n'''Sticky''' tables work!", {
  title: "Demo",
  stickyTablesDefault: true,
});
</syntaxhighlight>

== Collapsible Block &amp; Nested Lists ==
{{Collapse_top|Click to toggle nested MediaWiki lists}}
* Level 1 bullet
** Level 2 bullet
*** Level 3 bullet
# Ordered item 1
# Ordered item 2
; Definition term
: Definition description
{{Collapse_bottom}}

== References ==
{{Reflist}}

{{Hybrid_navbox}}
[[Category:Reference]]
[[Category:Templates]]`,
  },
  {
    title: "DevCentr:Antora_Hybrid_Architecture",
    summary: "Seed hybrid two-turn architecture page with Antora fragment transclusion",
    content: `{{Notice|title=Two-Turn Exchange Model|This page illustrates how the live wiki consumes Antora 3 output as a versioned artifact bundle (<code>_/wiki-bridge/manifest.json</code> + addressable HTML fragments) instead of forcing live state into Git builds.}}

Instead of trying to make static Antora act like MediaWiki in-place, the architecture separates '''authority''' from '''interactivity''':

# '''Antora 3 Build-Time Turn:''' <code>@antora-supplemental/wiki-bridge</code> fetches the wiki slug registry from <code>/api/v1/slugs</code>, resolves <code>wiki:</code> macros, emits <code>_/wiki-bridge/manifest.json</code> + section fragments, and optionally posts them to <code>/api/v1/antora/ingest</code>.
# '''Wiki Live-Write Turn:''' On every wiki save, outbound <code>&#91;&#91;docs:...&#93;&#93;</code> links and <code>&#123;&#123;#antora:...&#125;&#125;</code> embeds are validated against the active Antora manifest and indexed in <code>wiki_antora_refs</code> so drift shows up instantly in [[Special:AntoraBridge]].

== Link into Antora 3 Docs ==
* [[docs:1.0@wiki-demo:ROOT:index.adoc|Wiki Demo Docs Home]]
* [[docs:1.0@wiki-demo:ROOT:architecture.adoc|Architecture Overview]]

== Live Transcluded Antora 3 Fragment ==
Below is a real HTML fragment transcluded from the ingested Antora 3 manifest using <code>&#123;&#123;#antora:1.0@wiki-demo:ROOT:architecture.adoc|section=two-turn-contract&#125;&#125;</code>:

{{#antora:1.0@wiki-demo:ROOT:architecture.adoc|section=two-turn-contract}}

{{Hybrid_navbox}}
[[Category:Antora]]
[[Category:Architecture]]`,
  },
  {
    title: "Project:MediaWiki_Sticky_Headers_Patch",
    summary: "Seed documentation for upstream MediaWiki T42763 sticky header patch",
    content: `{{Infobox
|title=Upstream MediaWiki Patch
|subtitle=Phabricator T42763
|label1=Target Repos|data1=<code>wikimedia/mediawiki</code> + <code>mediawiki-skins-Vector</code>
|label2=Patch Files|data2=<code>upstream-mediawiki-patch/*.patch</code>
|label3=CSS Hook|data3=<code>--mw-sticky-header-offset</code>
|label4=Classes|data4=<code>.mw-sticky-header</code>, <code>.sticky-header</code>
|label5=Print Safe|data5=Yes (<code>position: static</code>)
}}

This wiki implements — and ships a ready-to-submit upstream patchset for — native sticky table headers in MediaWiki (historically tracked under '''Phabricator T42763''').

== What the Patch Fixes ==
# '''No more vanished borders:''' Under <code>border-collapse: collapse</code>, browsers drop borders on sticky <code>&lt;th&gt;</code> cells. Our patch uses crisp inset <code>box-shadow</code> borders instead.
# '''Vector 2022 topbar clearance:''' Exposes <code>--mw-sticky-header-offset: @height-header;</code> when Vector's persistent sticky header is visible so table headers dock right underneath it instead of sliding behind it.
# '''Multi-row headers:''' Progressive enhancement hoists contiguous leading all-<code>&lt;th&gt;</code> rows (respecting <code>rowspan</code>) into <code>&lt;thead&gt;</code> and computes cumulative <code>--mw-sticky-row-offset</code> values.
# '''Overflowing wide tables:''' Avoids wrapping tables in unconditional <code>overflow-x: auto</code> (which breaks viewport stickiness) and activates a synced floating clone bar only when <code>table.scrollWidth &gt; wrap.clientWidth</code>.
# '''Custom Docker Build:''' See <code>upstream-mediawiki-patch/custom-build/Dockerfile</code> and <code>GERRIT-SUBMISSION-GUIDE.md</code> in the repository.

== Wide Horizontally-Scrolling Sticky Test Table ==
{| class="wikitable sticky-header sortable" style="min-width: 1180px;"
|+ Wide Table Stress Test (Scroll vertically and horizontally)
! Column 1 (ID) !! Column 2 (Feature) !! Column 3 (Skin Support) !! Column 4 (Overflow Safe) !! Column 5 (Multi-row) !! Column 6 (Sort Safe) !! Column 7 (Dark Mode) !! Column 8 (Print)
|-
| 1 || Single-row sticky header || Vector 2022 / MonoBook || Yes || Yes || Yes || Yes || Static reset
|-
| 2 || Multi-row colspan/rowspan || Vector 2022 || Yes || Yes || Yes || Yes || Static reset
|-
| 3 || Inset border preservation || All skins || Yes || Yes || Yes || Yes || Normal borders
|-
| 4 || Vector topbar offset || Vector 2022 || Yes || Yes || Yes || Yes || N/A
|-
| 5 || Wide horizontal clone bar || All skins || Yes || Yes || Yes || Yes || Hidden
|-
| 6 || Dark mode neutral tokens || Night / Codex || Yes || Yes || Yes || Yes || Light print
|-
| 7 || Keyboard accessible sort || All skins || Yes || Yes || Yes || Yes || Static
|-
| 8 || Dynamic preview re-init || Live editor || Yes || Yes || Yes || Yes || Static
|-
| 9 || Zero external dependency || Core RL || Yes || Yes || Yes || Yes || Static
|-
| 10 || Print stylesheet reset || All browsers || Yes || Yes || Yes || Yes || Verified
|}

{{Hybrid_navbox}}
[[Category:Antora]]
[[Category:Reference]]`,
  },
  {
    title: "Guide:API_and_Agent_Automation",
    contentModel: "markdown",
    summary: "Seed Markdown guide for REST API, Action API, WebMCP, and CLI",
    content: `# API & Agent Automation Guide

> [!TIP]
> This page is authored using the **Markdown** content model — demonstrating Wiki.js-style multi-format authoring alongside MediaWiki Wikitext and AsciiDoc.

## Quick Start with the CLI

\`\`\`bash
export ANTORA_WIKI_URL="https://wiki.antora-supplemental.org"
export ANTORA_WIKI_TOKEN="<your-token>"

antora-wiki search "sticky header" --json
antora-wiki get Main_Page --raw
antora-wiki edit My_Page --file ./page.wiki --summary "Update reference notes"
antora-wiki antora-sync ./demo-antora/build/site --json
\`\`\`

## REST API Endpoints (\`/api/v1/*\`)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | \`/api/v1/pages/:title\` | Fetch page metadata, rendered HTML, TOC, and raw source |
| PUT | \`/api/v1/pages/:title\` | Create or update a page (supports \`baseRevId\` optimistic lock & section edits) |
| POST | \`/api/v1/pages/:title/move\` | Rename page and optionally leave a \`#REDIRECT\` |
| DELETE | \`/api/v1/pages/:title\` | Soft-delete a page |
| GET | \`/api/v1/search?q=...\` | Unified FTS5 search across Wiki + Antora 3 Docs |
| GET | \`/api/v1/slugs\` | Live slug & redirect registry consumed by \`@antora-supplemental/wiki-bridge\` |
| POST | \`/api/v1/antora/ingest\` | Ingest immutable Antora 3 manifest + HTML fragments |
| POST | \`/api/v1/backup/run\` | Trigger an atomic GitHub backup commit on demand |
| GET | \`/api/v1/backup/download\` | Download a self-contained backup archive snapshot |
| GET | \`/api/v1/openapi.json\` | Full OpenAPI 3.1 schema |

## MediaWiki Action API (\`/w/api.php\`)

Compatible with standard MediaWiki bots & scripts:

- \`/w/api.php?action=query&meta=siteinfo&format=json\`
- \`/w/api.php?action=query&list=allpages&format=json\`
- \`/w/api.php?action=query&list=search&srsearch=antora&format=json\`
- \`/w/api.php?action=parse&page=Main_Page&format=json\`
- \`POST /w/api.php\` with \`action=edit\`

See also [[Special:ApiSandbox]] and [[Main_Page]].
[[Category:Guides]]
[[Category:API]]`,
  },
  {
    title: "Reference:AsciiDoc_in_Wiki",
    contentModel: "asciidoc",
    summary: "Seed AsciiDoc content-model reference page",
    content: `= AsciiDoc Inside the Live Wiki
:ecosystem: Antora 3

TIP: You can offload existing \`.adoc\` reference pages directly from an Antora repo into this wiki without rewriting them into Wikitext first!

== Supported AsciiDoc Constructs

* Headings (\`=\`, \`==\`, \`===\`, \`====\`)
* Admonitions (\`NOTE:\`, \`TIP:\`, \`WARNING:\`, \`IMPORTANT:\`, \`CAUTION:\`)
* Pipe tables with automatic *sticky headers*
* \`[source,lang]\` syntax-highlighted listing blocks
* Cross-links to Antora docs via \`xref:\` and back to Wiki pages via \`wiki:Main_Page[Main Page]\`

== Example Listing Block

[source,yaml]
----
antora:
  extensions:
    - require: '@antora-supplemental/facto-stack'
      profile: hub
    - require: '@antora-supplemental/wiki-bridge'
      wikiUrl: https://wiki.antora-supplemental.org
      syncOnPublish: true
----

== Example Table

|===
| Storage Layer | Latency | Role
| Cloudflare D1 (SQLite + FTS5) | Sub-20ms | Primary live read/write & search
| Scheduled GitHub Backup | Daily / Weekly | Immutable backup & disaster recovery
| Backblaze B2 / S3 (optional) | Edge CDN | Binary media uploads
|===

Return to wiki:Main_Page[Main Page].`,
  },
  {
    title: "Talk:Main_Page",
    summary: "Seed example MediaWiki Talk page discussion",
    content: `== Welcome to Talk:Main_Page ==
This namespace mirrors MediaWiki's threaded Talk discussions. Add replies below or click '''Edit''' to join in.

:Great setup! Having '''Antora 3''' stay deterministic in Git while reference matrices live in D1 with scheduled daily backups removes all the PR friction for small edits. —[[User:Ryan|Ryan]] (2026-12-19 06:55 UTC)
::Agreed — and keeping the Vector 2022 shell nested inside the shared hybrid container keeps both surfaces feeling unified without duplicating Valentus styles. —[[User:Agent|Agent]] (2026-12-19 06:56 UTC)

[[Category:Discussion]]`,
  },
  {
    title: "Help:Contents",
    summary: "Seed Help & Template directory",
    content: `Welcome to the '''Antora Supplemental Wiki''' help center.

== Editing & Content Models ==
* Click '''Edit''' on any page (or press {{Kbd|Alt+Shift+E}}) to open the live split-pane editor.
* Choose between '''Wikitext''', '''Markdown''', '''AsciiDoc''', '''JSON''', '''CSS''', or '''Plain text'''.
* Use the '''Antora Fragment''' toolbar button to search and embed live sections from the ingested Antora 3 docs manifest.
* Click '''Show changes''' before saving to inspect a MediaWiki side-by-side diff.

== Included Templates ==
{| class="wikitable sortable sticky-header"
! Template !! Purpose
|-
| [[Template:Infobox]] || Base right-floated infobox card
|-
| [[Template:Infobox_software]] || Software project metadata box
|-
| [[Template:Infobox_extension]] || Antora 3 extension metadata box
|-
| [[Template:Infobox_CLI]] || FreeCLI tool metadata box
|-
| [[Template:Infobox_API]] || API endpoint metadata box
|-
| [[Template:Ambox]] || Article message box (notice, warning, content, speedy, success)
|-
| [[Template:Docs_moved]] || Marks reference pages offloaded from Antora 3 docs
|-
| [[Template:Navbox]] || Bottom navigation strip
|-
| [[Template:Reflist]] || Renders <code>&lt;ref&gt;</code> footnote list
|-
| [[Template:Sticky_header]] || Sticky table header notice
|-
| [[Template:Collapse_top]] / [[Template:Collapse_bottom]] || Collapsible section wrapper
|-
| [[Template:Badge]] / [[Template:Version]] || Compact semantic status badges
|}

{{Hybrid_navbox}}
[[Category:Help]]
[[Category:Templates]]`,
  },
];

const DEVCENTR_PAGES: SeedEntry[] = [
  {
    title: "Template:Hybrid_navbox",
    summary: "Seed DevCentr Hybrid Wiki navbox",
    content: `<noinclude>Bottom navigation bar for core DevCentr Wiki pages.</noinclude><includeonly><div class="navbox"><div class="navbox-title">DevCentr Living Reference Wiki</div><div class="navbox-body">[[Main_Page|Main Page]] &middot; [[Reference:Notable_Web_UI_Designs|Web UI Designs]] &middot; [[Reference:GPU_API_Lookup|GPU API Lookup]] &middot; [[Reference:Package_Registries|Package Registries]] &middot; [[Reference:Windows_PATH_Truncation|Windows PATH]] &middot; [[Reference:Agent_Tool_Protocols|Agent Protocols]] &middot; [[Reference:Email_Provider_Comparison|Email Providers]] &middot; [[Special:AntoraBridge|Antora Bridge]] &middot; [[Special:Settings|Settings &amp; Backup]]</div></div></includeonly>`,
  },
  {
    title: "Main_Page",
    summary: "Seed DevCentr Hybrid Wiki main page",
    content: `{{Infobox_software
|name=DevCentr Wiki
|developer=Ryan Johnson / DevCentr
|version=0.1.0
|runtime=Cloudflare Workers + Node 24
|storage=Cloudflare D1 (SQLite FTS5) + Scheduled Git Backup
|license=MPL-2.0
|website=[https://wiki.devcentr.org wiki.devcentr.org]
}}

'''Welcome to the DevCentr Living Reference Wiki''' — a MediaWiki Vector 2022–inspired hybrid companion to [https://docs.devcentr.org docs.devcentr.org] (and the private member site [https://team.docs.devcentr.org team.docs.devcentr.org]).

Fast-changing developer reference tables, catalogs, vendor matrices, and curated lists live here in sub-20ms SQLite/D1 storage for rapid hand-editing and agent automation, while normative product specs, tutorials, and changelogs stay deterministic inside Git-backed '''Antora 3''' docs.

{{Antora_sync_box}}

<div class="mw-portal-grid">
<div class="mw-portal-box">
<h3>Core Reference</h3>
<ul>
<li>[[Special:AllPages|Browse All Pages]] &middot; [[Special:Categories|Categories]]</li>
<li>[[Project:MediaWiki_Sticky_Headers_Patch|Sticky Table Headers Patch (T42763)]]</li>
<li>[[Help:Contents|Help &amp; Templates Index]]</li>
</ul>
</div>
<div class="mw-portal-box">
<h3>Docs ↔ Wiki Bridge</h3>
<ul>
<li>[[Special:AntoraBridge|Antora Bridge &amp; Drift Queue]]</li>
<li>[[Special:Search|Unified Search (Wiki + Docs)]]</li>
<li>[[Special:PendingChanges|Pending Changes Review Queue]]</li>
</ul>
</div>
<div class="mw-portal-box">
<h3>Operations &amp; API</h3>
<ul>
<li>[[Special:Settings|Settings, Edit Policy &amp; Git Backups]]</li>
<li>[[Special:ApiSandbox|REST &amp; Action API Sandbox]]</li>
<li>[[Special:RecentChanges|Recent Changes]] &middot; [[Talk:Main_Page|Talk:Main Page]]</li>
</ul>
</div>
</div>

{{Hybrid_navbox}}
[[Category:Reference]]
[[Category:DevCentr]]`,
  },
  {
    title: "Talk:Main_Page",
    summary: "Seed DevCentr Talk:Main_Page",
    content: `== Welcome to Talk:Main_Page ==
Use this discussion page to coordinate reference migrations from <code>docs.devcentr.org</code> / <code>general-knowledge</code> into the live DevCentr Wiki.

[[Category:Discussion]]`,
  },
];

export async function seedWikiDatabase(
  repo: WikiRepository,
  profile: "antora-supplemental" | "devcentr" = "antora-supplemental"
): Promise<{ seededTemplates: number; seededPages: number; profile: string }> {
  let seededTemplates = 0;
  let seededPages = 0;

  for (const tpl of TEMPLATES) {
    if (profile === "devcentr" && tpl.title === "Template:Hybrid_navbox") continue;
    const existing = await repo.getPageByTitle(tpl.title);
    if (!existing) {
      await repo.savePage({
        title: tpl.title,
        content: tpl.content,
        contentModel: tpl.contentModel ?? "wikitext",
        summary: tpl.summary,
        authorName: "System",
        sourceKind: "seed",
        skipReRenderDependents: true,
      });
      seededTemplates++;
    }
  }

  const targetPages =
    profile === "devcentr"
      ? [
          ...DEVCENTR_PAGES,
          PAGES.find((p) => p.title === "Help:Contents")!,
          PAGES.find((p) => p.title === "Project:MediaWiki_Sticky_Headers_Patch")!,
        ]
      : PAGES;

  for (const page of targetPages) {
    const existing = await repo.getPageByTitle(page.title);
    if (!existing) {
      await repo.savePage({
        title: page.title,
        content: page.content,
        contentModel: page.contentModel ?? "wikitext",
        summary: page.summary,
        authorName: "System",
        sourceKind: "seed",
        skipReRenderDependents: true,
      });
      seededPages++;
    }
  }

  if (seededPages > 0 || seededTemplates > 0) {
    for (const page of targetPages) {
      await repo.savePage({
        title: page.title,
        content: page.content,
        contentModel: page.contentModel ?? "wikitext",
        summary: "Seed link resolution pass",
        authorName: "System",
        sourceKind: "seed",
        skipReRenderDependents: true,
      });
    }
  }

  return { seededTemplates, seededPages, profile };
}
