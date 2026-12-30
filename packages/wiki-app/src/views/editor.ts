import {
  escapeHtml,
  type ContentModel,
  type PageContextMetadata,
  parseTitle,
  slugToHref,
} from "@antora-supplemental/wikitext-engine";

const MODEL_LABELS: Record<string, string> = {
  wikitext: "MediaWiki Wikitext",
  centrmark: "CentrMark (.cmk)",
  asciidoc: "AsciiDoc (Antora)",
  markdown: "Markdown (GFM + Wikilinks)",
  json: "JSON / TemplateData",
  css: "CSS / TemplateStyles",
  plain: "Plain Text",
};

function buildMismatchWarningHtml(opts: {
  selected: ContentModel;
  siteDefault: ContentModel;
  isNew: boolean;
}): string {
  if (opts.selected === opts.siteDefault) return "";
  const defaultLabel = MODEL_LABELS[opts.siteDefault] || opts.siteDefault;
  const selectedLabel = MODEL_LABELS[opts.selected] || opts.selected;
  const reducedLine =
    opts.selected !== "wikitext"
      ? `<p><strong>Reduced capabilities:</strong> ${escapeHtml(selectedLabel)} pages do not support MediaWiki <code>{{Templates}}</code>, <code>{{#antora:...}}</code> fragment transclusions, infoboxes, or section-level editing. Page metadata in the <em>Page metadata</em> panel below works across all formats.</p>`
      : "";
  const switchBtn = opts.isNew
    ? `<p style="margin-top:0.5rem;"><button type="button" class="mw-tool-btn" id="mw-switch-default-model">Switch to ${escapeHtml(defaultLabel)}</button></p>`
    : "";
  return `<div class="ambox-title">Format mismatch</div>
    <p>This site's preferred format is <strong>${escapeHtml(defaultLabel)}</strong>, while this page is set to <strong>${escapeHtml(selectedLabel)}</strong>. Mixing markup formats across a site creates inconsistent authoring conventions (admins can change the default in <a href="/wiki/Special:Settings">Special:Settings</a>).</p>
    ${reducedLine}
    ${switchBtn}`;
}

export function renderEditorBody(opts: {
  title: string;
  initialContent: string;
  contentModel: ContentModel;
  siteDefaultModel?: ContentModel;
  metadata?: PageContextMetadata;
  baseRevId: number | null;
  section: number;
  canEdit: boolean;
  editAccess?: "direct" | "pending" | "denied";
  isNew: boolean;
}): string {
  const parsed = parseTitle(opts.title);
  const readHref = slugToHref(parsed.slug);
  const access = opts.editAccess ?? (opts.canEdit ? "direct" : "denied");
  const writable = access === "direct" || access === "pending";
  const siteDefaultModel: ContentModel = opts.siteDefaultModel || "wikitext";
  const showMismatch = opts.contentModel !== siteDefaultModel;
  const meta = opts.metadata || {};

  const setMetaCount = [
    meta.description,
    meta.audience,
    meta.usageContext,
    meta.status,
    meta.diataxis,
    meta.docType,
    meta.keywords?.length ? "1" : "",
    meta.canonicalDocsUrl,
  ].filter(Boolean).length;

  const authNotice =
    access === "denied"
      ? `<div class="mw-message-box mw-message-box-warning"><div class="ambox-title">Read-only preview</div><p>Editing requires authentication under the current wiki edit policy. <a href="/wiki/Special:Login">Log in</a> or change the policy in <a href="/wiki/Special:Settings">Special:Settings</a>.</p></div>`
      : access === "pending"
        ? `<div class="mw-message-box ambox-notice"><div class="ambox-title">Pending Changes Review Mode</div><p>Your edit will be queued in <a href="/wiki/Special:PendingChanges">Special:PendingChanges</a> for quick approval by an organization steward before appearing live.</p></div>`
        : "";

  const models: Array<{ id: ContentModel; label: string }> = [
    { id: "wikitext", label: "MediaWiki Wikitext" },
    { id: "centrmark", label: "CentrMark (.cmk)" },
    { id: "markdown", label: "Markdown (GFM + Wikilinks)" },
    { id: "asciidoc", label: "AsciiDoc (Antora)" },
    { id: "json", label: "JSON / TemplateData" },
    { id: "css", label: "CSS / TemplateStyles" },
    { id: "plain", label: "Plain Text" },
  ];

  const mismatchHtml = buildMismatchWarningHtml({
    selected: opts.contentModel,
    siteDefault: siteDefaultModel,
    isNew: opts.isNew,
  });

  return `<article class="mw-body">
    <div class="vector-page-titlebar">
      <h1 class="firstHeading">${opts.isNew ? "Creating" : opts.section > 0 ? `Editing section ${opts.section} of` : "Editing"} ${escapeHtml(parsed.fullTitle)}</h1>
      <div class="vector-page-titlebar-meta">
        <a class="hybrid-btn" href="${readHref}">Cancel</a>
      </div>
    </div>

    ${authNotice}

    <form id="mw-edit-form" class="mw-editor-shell" data-slug="${escapeHtml(parsed.slug)}" data-title="${escapeHtml(parsed.fullTitle)}" data-site-default="${escapeHtml(siteDefaultModel)}" data-is-new="${opts.isNew ? "1" : "0"}">
      <input type="hidden" id="mw-base-rev" value="${opts.baseRevId ?? ""}" />
      <input type="hidden" id="mw-section-idx" value="${opts.section}" />

      <div class="mw-editor-toolbar" role="toolbar" aria-label="Formatting toolbar">
        <button type="button" class="mw-tool-btn" data-insert="bold" title="Bold"><strong>B</strong></button>
        <button type="button" class="mw-tool-btn" data-insert="italic" title="Italic"><em>I</em></button>
        <button type="button" class="mw-tool-btn" data-insert="h2">H2</button>
        <button type="button" class="mw-tool-btn" data-insert="h3">H3</button>
        <button type="button" class="mw-tool-btn" data-insert="link">[[Link]]</button>
        <button type="button" class="mw-tool-btn" data-insert="docs-link">[[docs:]]</button>
        <button type="button" class="mw-tool-btn" data-open-modal="antora">Antora Fragment</button>
        <button type="button" class="mw-tool-btn" data-open-modal="template">Template</button>
        <button type="button" class="mw-tool-btn" data-open-modal="table">Sticky Table</button>
        <button type="button" class="mw-tool-btn" data-insert="code">Code</button>
        <button type="button" class="mw-tool-btn" data-insert="ref">&lt;ref&gt;</button>
        <button type="button" class="mw-tool-btn" data-insert="sig">~~~~</button>
        <span style="flex:1"></span>
        <select id="mw-content-model" class="mw-select mw-tool-select" aria-label="Content model">
          ${models.map((m) => `<option value="${m.id}"${m.id === opts.contentModel ? " selected" : ""}>${escapeHtml(m.label)}</option>`).join("")}
        </select>
        <button type="button" class="mw-tool-btn" id="mw-toggle-split">Split preview</button>
      </div>

      <div id="mw-format-mismatch-warning" class="mw-message-box mw-message-box-warning mw-format-mismatch-warning" role="alert"${showMismatch ? "" : " hidden"}>${mismatchHtml}</div>

      <div id="mw-editor-panes" class="mw-editor-panes is-split">
        <textarea id="mw-editor-textarea" class="mw-editor-textarea" aria-label="Page source editor" spellcheck="true" ${writable ? "" : "readonly"}>${escapeHtml(opts.initialContent)}</textarea>
        <div id="mw-editor-preview" class="mw-editor-preview mw-parser-output">
          <p style="color:var(--color-subtle)">Live preview loading…</p>
        </div>
      </div>

      <div id="mw-diff-output" style="margin-top:0.85rem;" hidden></div>

      <details class="mw-editor-page-meta" id="mw-editor-page-meta">
        <summary>Page metadata (Antora context &amp; attribution)${setMetaCount ? ` &mdash; ${setMetaCount} field${setMetaCount === 1 ? "" : "s"} set` : ""}</summary>
        <div class="mw-editor-page-meta-grid">
          <label class="is-full" style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Description</span>
            <input id="mw-meta-description" class="mw-input" type="text" value="${escapeHtml(meta.description || "")}" placeholder="Concise summary used for meta description and JSON-LD" ${writable ? "" : "disabled"} />
          </label>
          <label style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Audience role</span>
            <input id="mw-meta-audience" class="mw-input" type="text" value="${escapeHtml(meta.audience || "")}" placeholder="e.g. Developers integrating MCP or CLI tools" ${writable ? "" : "disabled"} />
          </label>
          <label style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Usage context</span>
            <input id="mw-meta-usage-context" class="mw-input" type="text" value="${escapeHtml(meta.usageContext || "")}" placeholder="e.g. When evaluating agent tool protocols" ${writable ? "" : "disabled"} />
          </label>
          <label style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Status</span>
            <input id="mw-meta-status" list="mw-meta-status-list" class="mw-input" type="text" value="${escapeHtml(meta.status || "")}" placeholder="living, draft, stable, deprecated…" ${writable ? "" : "disabled"} />
            <datalist id="mw-meta-status-list">
              <option value="living"></option>
              <option value="draft"></option>
              <option value="stable"></option>
              <option value="deprecated"></option>
              <option value="superseded"></option>
            </datalist>
          </label>
          <label style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Di&aacute;taxis</span>
            <select id="mw-meta-diataxis" class="mw-select" ${writable ? "" : "disabled"}>
              <option value=""${!meta.diataxis ? " selected" : ""}>Unspecified</option>
              <option value="reference"${meta.diataxis === "reference" ? " selected" : ""}>reference</option>
              <option value="explanation"${meta.diataxis === "explanation" ? " selected" : ""}>explanation</option>
              <option value="how-to"${meta.diataxis === "how-to" ? " selected" : ""}>how-to</option>
              <option value="tutorial"${meta.diataxis === "tutorial" ? " selected" : ""}>tutorial</option>
            </select>
          </label>
          <label style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Doc type</span>
            <input id="mw-meta-doc-type" class="mw-input" type="text" value="${escapeHtml(meta.docType || "")}" placeholder="e.g. reference, comparison, guide" ${writable ? "" : "disabled"} />
          </label>
          <label style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Keywords (comma-separated)</span>
            <input id="mw-meta-keywords" class="mw-input" type="text" value="${escapeHtml((meta.keywords || []).join(", "))}" placeholder="e.g. mcp, cli, agents" ${writable ? "" : "disabled"} />
          </label>
          <label class="is-full" style="display:grid;gap:0.2rem;font-size:0.8rem;">
            <span>Canonical Antora Docs URL</span>
            <input id="mw-meta-canonical-docs-url" class="mw-input" type="url" value="${escapeHtml(meta.canonicalDocsUrl || "")}" placeholder="https://docs.example.org/component/page/" ${writable ? "" : "disabled"} />
          </label>
        </div>
      </details>

      <div class="mw-editor-meta">
        <label class="mw-editor-meta-summary">
          <span>Edit summary</span>
          <input id="mw-edit-summary" class="mw-input" type="text" placeholder="Briefly describe your change…" maxlength="300" />
        </label>
        <label class="mw-editor-meta-minor">
          <input id="mw-minor-edit" type="checkbox" /> Minor edit
        </label>
        <div class="mw-editor-meta-actions">
          <button type="button" class="hybrid-btn" id="mw-show-diff">Show changes</button>
          <button type="submit" class="hybrid-btn hybrid-btn-primary" id="mw-save-btn" ${writable ? "" : "disabled"}>${access === "pending" ? "Submit for review" : "Save page"}</button>
        </div>
      </div>
      <div id="mw-edit-status" style="margin-top:0.5rem;font-size:0.85rem;"></div>
    </form>

    <!-- Modals -->
    <div id="mw-modal-backdrop" class="mw-modal-backdrop" hidden>
      <div class="mw-modal" role="dialog" aria-modal="true" aria-labelledby="mw-modal-title">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
          <h3 id="mw-modal-title" style="margin:0;">Insert</h3>
          <button type="button" class="hybrid-icon-btn" id="mw-modal-close" aria-label="Close">&times;</button>
        </div>
        <div id="mw-modal-body"></div>
      </div>
    </div>
  </article>

  <script>
  (function () {
    const form = document.getElementById('mw-edit-form');
    const ta = document.getElementById('mw-editor-textarea');
    const prev = document.getElementById('mw-editor-preview');
    const panes = document.getElementById('mw-editor-panes');
    const modelSel = document.getElementById('mw-content-model');
    const mismatchEl = document.getElementById('mw-format-mismatch-warning');
    const diffOut = document.getElementById('mw-diff-output');
    const statusEl = document.getElementById('mw-edit-status');
    const slug = form.dataset.slug;
    const title = form.dataset.title;
    const siteDefault = form.dataset.siteDefault || 'wikitext';
    const isNew = form.dataset.isNew === '1';
    const MODEL_LABELS = ${JSON.stringify(MODEL_LABELS)};
    let timer = null;

    function esc(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function updateMismatchWarning() {
      const selected = modelSel.value;
      if (selected === siteDefault) {
        mismatchEl.hidden = true;
        mismatchEl.innerHTML = '';
        return;
      }
      const defLabel = MODEL_LABELS[siteDefault] || siteDefault;
      const selLabel = MODEL_LABELS[selected] || selected;
      const reduced = selected !== 'wikitext'
        ? '<p><strong>Reduced capabilities:</strong> ' + esc(selLabel) + ' pages do not support MediaWiki <code>{{Templates}}</code>, <code>{{#antora:...}}</code> fragment transclusions, infoboxes, or section-level editing. Page metadata in the <em>Page metadata</em> panel below works across all formats.</p>'
        : '';
      const sw = isNew
        ? '<p style="margin-top:0.5rem;"><button type="button" class="mw-tool-btn" id="mw-switch-default-model">Switch to ' + esc(defLabel) + '</button></p>'
        : '';
      mismatchEl.innerHTML = '<div class="ambox-title">Format mismatch</div>' +
        '<p>This site\\u2019s preferred format is <strong>' + esc(defLabel) + '</strong>, while this page is set to <strong>' + esc(selLabel) + '</strong>. Mixing markup formats across a site creates inconsistent authoring conventions (admins can change the default in <a href="/wiki/Special:Settings">Special:Settings</a>).</p>' +
        reduced + sw;
      mismatchEl.hidden = false;
      bindSwitchBtn();
    }

    function bindSwitchBtn() {
      const btn = document.getElementById('mw-switch-default-model');
      if (btn) {
        btn.onclick = () => {
          modelSel.value = siteDefault;
          modelSel.dispatchEvent(new Event('change'));
        };
      }
    }
    bindSwitchBtn();

    function insertText(before, after, placeholder) {
      const s = ta.selectionStart, e = ta.selectionEnd;
      const sel = ta.value.slice(s, e) || placeholder || '';
      ta.value = ta.value.slice(0, s) + before + sel + (after || '') + ta.value.slice(e);
      ta.focus();
      ta.selectionStart = s + before.length;
      ta.selectionEnd = s + before.length + sel.length;
      schedulePreview();
    }

    async function refreshPreview() {
      if (prev.hidden) return;
      try {
        const res = await fetch('/api/v1/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, content: ta.value, contentModel: modelSel.value }),
        });
        const data = await res.json();
        prev.innerHTML = data.html || '';
        if (window.AntoraWikiStickyTables) window.AntoraWikiStickyTables.enhance(prev);
      } catch {}
    }

    function schedulePreview() {
      clearTimeout(timer);
      timer = setTimeout(refreshPreview, 240);
    }

    ta.addEventListener('input', schedulePreview);
    modelSel.addEventListener('change', () => {
      updateMismatchWarning();
      refreshPreview();
    });
    const splitBtn = document.getElementById('mw-toggle-split');
    if (window.matchMedia && window.matchMedia('(max-width: 860px)').matches) {
      panes.classList.remove('is-split');
      prev.hidden = true;
      splitBtn.setAttribute('aria-pressed', 'false');
    } else {
      splitBtn.setAttribute('aria-pressed', 'true');
    }
    refreshPreview();

    splitBtn.addEventListener('click', () => {
      const split = panes.classList.toggle('is-split');
      prev.hidden = !split;
      splitBtn.setAttribute('aria-pressed', String(split));
      if (split) refreshPreview();
    });

    document.querySelectorAll('[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.insert;
        if (k === 'bold') insertText("'''", "'''", 'bold text');
        else if (k === 'italic') insertText("''", "''", 'italic text');
        else if (k === 'h2') insertText('\\n== ', ' ==\\n', 'Section heading');
        else if (k === 'h3') insertText('\\n=== ', ' ===\\n', 'Subsection');
        else if (k === 'link') insertText('[[', ']]', 'Page_Title|Display text');
        else if (k === 'docs-link') insertText('[[docs:', ']]', '1.0@wiki-demo:ROOT:index.adoc|Docs');
        else if (k === 'code') insertText('<syntaxhighlight lang="typescript">\\n', '\\n</syntaxhighlight>', '// code');
        else if (k === 'ref') insertText('<ref>', '</ref>', 'Citation source');
        else if (k === 'sig') insertText('~~~~', '', '');
      });
    });

    const backdrop = document.getElementById('mw-modal-backdrop');
    const modalTitle = document.getElementById('mw-modal-title');
    const modalBody = document.getElementById('mw-modal-body');
    let lastModalTrigger = null;
    const closeModal = () => {
      backdrop.hidden = true;
      if (lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
        lastModalTrigger.focus();
        lastModalTrigger = null;
      }
    };
    document.getElementById('mw-modal-close').addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
    document.addEventListener('keydown', (e) => {
      if (backdrop.hidden) return;
      if (e.key === 'Escape') {
        closeModal();
        return;
      }
      if (e.key === 'Tab') {
        const modal = backdrop.querySelector('.mw-modal');
        if (!modal) return;
        const focusable = Array.from(
          modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter((el) => el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !modal.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !modal.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    });

    document.querySelectorAll('[data-open-modal]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.openModal;
        lastModalTrigger = btn;
        backdrop.hidden = false;
        document.getElementById('mw-modal-close').focus();
        if (kind === 'table') {
          modalTitle.textContent = 'Insert Sticky Wikitable';
          modalBody.innerHTML = '<div style="display:grid;gap:0.6rem;">' +
            '<label>Rows: <input id="tbl-rows" type="number" class="mw-input" value="4" min="1" max="50" style="width:5rem"></label>' +
            '<label>Columns: <input id="tbl-cols" type="number" class="mw-input" value="3" min="1" max="12" style="width:5rem"></label>' +
            '<label><input id="tbl-sticky" type="checkbox" checked> Sticky header</label>' +
            '<label><input id="tbl-sort" type="checkbox" checked> Sortable columns</label>' +
            '<button type="button" class="hybrid-btn hybrid-btn-primary" id="tbl-go">Insert table</button></div>';
          document.getElementById('tbl-go').onclick = () => {
            const rows = Math.max(1, parseInt(document.getElementById('tbl-rows').value, 10) || 4);
            const cols = Math.max(1, parseInt(document.getElementById('tbl-cols').value, 10) || 3);
            const classes = ['wikitable'];
            if (document.getElementById('tbl-sort').checked) classes.push('sortable');
            if (document.getElementById('tbl-sticky').checked) classes.push('sticky-header');
            let wt = '\\n{| class="' + classes.join(' ') + '"\\n|+ Table caption\\n! ' + Array.from({length: cols}, (_, i) => 'Header ' + (i+1)).join(' !! ') + '\\n';
            for (let r = 0; r < rows; r++) {
              wt += '|-\\n| ' + Array.from({length: cols}, (_, c) => 'Row ' + (r+1) + ' Col ' + (c+1)).join(' || ') + '\\n';
            }
            wt += '|}\\n';
            insertText(wt, '', '');
            closeModal();
          };
        } else if (kind === 'template') {
          modalTitle.textContent = 'Insert MediaWiki Template';
          const res = await fetch('/api/v1/templates');
          const data = await res.json();
          const list = (data.templates || []).map((t) => {
            const short = esc(t.full_title.replace(/^Template:/, ''));
            return '<button type="button" class="mw-tool-btn" style="margin:0.2rem;" data-tpl="' + short + '">' + short + '</button>';
          }).join('');
          modalBody.innerHTML = '<div>' + (list || 'No templates found.') + '</div>';
          modalBody.querySelectorAll('[data-tpl]').forEach((b) => {
            b.onclick = () => { insertText('{{' + b.dataset.tpl + '|', '}}', 'value'); closeModal(); };
          });
        } else if (kind === 'antora') {
          modalTitle.textContent = 'Embed Antora 3 Fragment';
          const res = await fetch('/api/v1/antora/pages');
          const data = await res.json();
          const pages = data.pages || [];
          if (!pages.length) {
            modalBody.innerHTML = '<p>No Antora manifest ingested yet. Run <code>antora-wiki antora-sync</code> to populate docs coordinates.</p>';
          } else {
            modalBody.innerHTML = pages.map((p) =>
              '<div style="padding:0.45rem;border-bottom:1px solid var(--border-color-muted);display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">' +
              '<div style="min-width:0;"><strong>' + esc(p.title) + '</strong><br><code style="font-size:0.75rem;">' + esc(p.coord) + '</code></div>' +
              '<button type="button" class="mw-tool-btn" data-coord="' + esc(p.coord) + '">Embed</button></div>'
            ).join('');
            modalBody.querySelectorAll('[data-coord]').forEach((b) => {
              b.onclick = () => { insertText('{{#antora:' + b.dataset.coord + '}}', '', ''); closeModal(); };
            });
          }
        }
      });
    });

    document.getElementById('mw-show-diff').addEventListener('click', async () => {
      const res = await fetch('/api/v1/diff/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, content: ta.value, section: Number(document.getElementById('mw-section-idx').value || 0) }),
      });
      const data = await res.json();
      diffOut.innerHTML = '<h3 style="margin:0 0 0.35rem;">Changes Preview</h3>' + (data.html || '');
      diffOut.hidden = false;
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      statusEl.textContent = 'Saving…';
      const saveBtn = document.getElementById('mw-save-btn');
      saveBtn.disabled = true;
      const kwRaw = document.getElementById('mw-meta-keywords').value || '';
      const metadata = {
        description: document.getElementById('mw-meta-description').value || '',
        audience: document.getElementById('mw-meta-audience').value || '',
        usageContext: document.getElementById('mw-meta-usage-context').value || '',
        status: document.getElementById('mw-meta-status').value || '',
        diataxis: document.getElementById('mw-meta-diataxis').value || '',
        docType: document.getElementById('mw-meta-doc-type').value || '',
        keywords: kwRaw.split(',').map((s) => s.trim()).filter(Boolean),
        canonicalDocsUrl: document.getElementById('mw-meta-canonical-docs-url').value || '',
      };
      try {
        const res = await fetch('/api/v1/pages/' + encodeURIComponent(slug), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            content: ta.value,
            contentModel: modelSel.value,
            metadata,
            summary: document.getElementById('mw-edit-summary').value,
            isMinor: document.getElementById('mw-minor-edit').checked,
            baseRevId: document.getElementById('mw-base-rev').value ? Number(document.getElementById('mw-base-rev').value) : null,
            section: Number(document.getElementById('mw-section-idx').value || 0),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          statusEl.innerHTML = '<span style="color:var(--color-destructive);">Error: ' + esc(data.error || res.statusText) + '</span>';
          saveBtn.disabled = false;
          return;
        }
        if (data.queued) {
          statusEl.innerHTML = '<div class="mw-message-box mw-message-box-success"><p>Submitted for steward review (#' + data.pendingEditId + '). View queue at <a href="/wiki/Special:PendingChanges">Special:PendingChanges</a>.</p></div>';
          saveBtn.disabled = false;
          return;
        }
        window.location.href = '/wiki/' + encodeURIComponent(slug).replace(/%3A/gi, ':');
      } catch (err) {
        statusEl.textContent = 'Network error: ' + err.message;
        saveBtn.disabled = false;
      }
    });
  })();
  </script>`;
}
