/*
 * Shared Hybrid Shell Runtime (@antora-supplemental/hybrid-shell)
 * - Syncs Light/Dark theme with Valentus (localStorage['antora-theme-mode'])
 * - Syncs Dual-Skin UI theme (Modern | Classic Vector 2022 via localStorage['wiki-ui-skin'] + ?ui=)
 * - Syncs Vector 2022 Appearance settings (font size, content width, sticky tables)
 * - Powers Modern Reading Preferences popover
 * - Powers left-sidebar Contents/Page-Tree tabs & active heading scroll-spy
 * - Powers unified Search/Ask omnibox dropdown (Wiki + Antora Docs)
 * - Powers collapsible blocks, keyboard shortcuts, and WebMCP (document.modelContext)
 */
(function () {
  "use strict";

  function applyTheme(mode) {
    const html = document.documentElement;
    const isDark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    html.classList.toggle("dark-theme", isDark);
    html.classList.toggle("skin-theme-clientpref-night", isDark);
    html.setAttribute("data-theme", isDark ? "dark" : "light");
    const btn = document.getElementById("hybrid-theme-toggle");
    if (btn) btn.setAttribute("aria-pressed", String(isDark));
  }

  function normalizeSkin(raw) {
    const val = String(raw || "").trim().toLowerCase();
    return val === "classic" || val === "modern" ? val : null;
  }

  function syncRadioGroup(selector, value) {
    document.querySelectorAll(selector).forEach((r) => {
      const matched = r.value === value;
      r.checked = matched;
      const lbl = r.closest("label");
      if (lbl) lbl.classList.toggle("is-selected", matched);
    });
  }

  function syncUiSkinControls(skin) {
    document.querySelectorAll("[data-ui-skin-btn]").forEach((btn) => {
      const active = btn.getAttribute("data-ui-skin-btn") === skin;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    syncRadioGroup('input[name="mw-ui-skin"], input[name="mw-ui-skin-pop"]', skin);
  }

  function applyUiSkin(rawSkin, opts) {
    const skin = normalizeSkin(rawSkin) || "modern";
    const html = document.documentElement;
    const current = normalizeSkin(html.getAttribute("data-ui-skin"));
    const animate = Boolean(opts && opts.animate && current && current !== skin);
    const persist = !opts || opts.persist !== false;

    const commit = () => {
      html.setAttribute("data-ui-skin", skin);
      if (persist) {
        try {
          localStorage.setItem("wiki-ui-skin", skin);
        } catch {}
      }
      syncUiSkinControls(skin);
      if (window.AntoraWikiStickyTables) {
        window.AntoraWikiStickyTables.enhance(document);
      }
    };

    if (!animate) {
      commit();
      return;
    }
    const reduced =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof document.startViewTransition !== "function") {
      commit();
      return;
    }
    html.classList.add("wiki-vt-ui-swap");
    try {
      const vt = document.startViewTransition(() => commit());
      const done = () => html.classList.remove("wiki-vt-ui-swap");
      vt.finished.then(done, done);
      if (vt.ready && typeof vt.ready.catch === "function") vt.ready.catch(() => {});
    } catch {
      html.classList.remove("wiki-vt-ui-swap");
      commit();
    }
  }

  function resolveInitialSkin() {
    try {
      const params = new URLSearchParams(window.location.search);
      const qSkin = normalizeSkin(params.get("ui") || params.get("skin"));
      if (qSkin) {
        localStorage.setItem("wiki-ui-skin", qSkin);
        return qSkin;
      }
      const saved = normalizeSkin(localStorage.getItem("wiki-ui-skin"));
      if (saved) return saved;
    } catch {}
    return normalizeSkin(document.documentElement.getAttribute("data-default-ui-skin")) || "modern";
  }

  function initUiSkin() {
    const initial = resolveInitialSkin();
    applyUiSkin(initial, { animate: false, persist: false });

    document.querySelectorAll("[data-ui-skin-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = normalizeSkin(btn.getAttribute("data-ui-skin-btn"));
        if (next) applyUiSkin(next, { animate: true, persist: true });
      });
    });

    document.querySelectorAll('input[name="mw-ui-skin"], input[name="mw-ui-skin-pop"]').forEach((r) => {
      r.addEventListener("change", () => {
        if (r.checked) applyUiSkin(r.value, { animate: true, persist: true });
      });
    });
  }

  function initPrefsPopover() {
    const toggle = document.getElementById("wiki-prefs-toggle");
    const pop = document.getElementById("wiki-prefs-popover");
    if (!toggle || !pop) return;

    function setOpen(open) {
      pop.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
    }

    toggle.addEventListener("click", (ev) => {
      ev.stopPropagation();
      setOpen(pop.hidden);
    });

    document.addEventListener("click", (ev) => {
      if (!pop.hidden && !ev.target.closest(".wiki-prefs-wrap")) {
        setOpen(false);
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !pop.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  function initSidebarDrawer() {
    const toggle = document.getElementById("hybrid-sidebar-toggle");
    const drawer = document.getElementById("mw-sidebar-drawer");
    const backdrop = document.getElementById("mw-sidebar-backdrop");
    const closeBtn = document.getElementById("mw-sidebar-close");
    if (!toggle || !drawer || !backdrop || !closeBtn) return;

    function getFocusable() {
      return Array.from(
        drawer.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
    }

    function openDrawer() {
      const prefsPop = document.getElementById("wiki-prefs-popover");
      const prefsToggle = document.getElementById("wiki-prefs-toggle");
      if (prefsPop && !prefsPop.hidden) {
        prefsPop.hidden = true;
        if (prefsToggle) prefsToggle.setAttribute("aria-expanded", "false");
      }
      drawer.classList.add("is-drawer-open");
      backdrop.hidden = false;
      document.documentElement.classList.add("mw-sidebar-open");
      toggle.setAttribute("aria-expanded", "true");
      closeBtn.focus();
    }

    function closeDrawer(restoreFocus) {
      if (!drawer.classList.contains("is-drawer-open")) return;
      drawer.classList.remove("is-drawer-open");
      backdrop.hidden = true;
      document.documentElement.classList.remove("mw-sidebar-open");
      toggle.setAttribute("aria-expanded", "false");
      if (restoreFocus && typeof toggle.focus === "function") {
        toggle.focus();
      }
    }

    toggle.addEventListener("click", () => {
      if (drawer.classList.contains("is-drawer-open")) {
        closeDrawer(true);
      } else {
        openDrawer();
      }
    });
    closeBtn.addEventListener("click", () => closeDrawer(true));
    backdrop.addEventListener("click", () => closeDrawer(true));

    drawer.addEventListener("click", (ev) => {
      const link = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      if (link && drawer.classList.contains("is-drawer-open")) {
        closeDrawer(false);
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (!drawer.classList.contains("is-drawer-open")) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        closeDrawer(true);
      } else if (ev.key === "Tab") {
        const focusable = getFocusable();
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (ev.shiftKey) {
          if (active === first || !drawer.contains(active)) {
            ev.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !drawer.contains(active)) {
            ev.preventDefault();
            first.focus();
          }
        }
      }
    });

    if (window.matchMedia) {
      const mq = window.matchMedia("(min-width: 1181px)");
      const onWide = (e) => {
        if (e.matches) closeDrawer(false);
      };
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onWide);
    }
  }

  function initAppearance() {
    const html = document.documentElement;
    const savedTheme = localStorage.getItem("antora-theme-mode") || "system";
    applyTheme(savedTheme);

    const savedSize = localStorage.getItem("mw-font-size") || "1";
    html.classList.remove(
      "vector-feature-custom-font-size-clientpref-0",
      "vector-feature-custom-font-size-clientpref-1",
      "vector-feature-custom-font-size-clientpref-2"
    );
    html.classList.add("vector-feature-custom-font-size-clientpref-" + savedSize);

    const savedWidth = localStorage.getItem("mw-content-width") || "1";
    html.classList.toggle("vector-feature-limited-width-clientpref-0", savedWidth === "0");

    const defaultSticky = html.getAttribute("data-sticky-tables") || "on";
    const savedSticky = localStorage.getItem("mw-sticky-tables") || defaultSticky;
    html.setAttribute("data-sticky-tables", savedSticky);

    const toggleBtn = document.getElementById("hybrid-theme-toggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const next = html.classList.contains("dark-theme") ? "light" : "dark";
        localStorage.setItem("antora-theme-mode", next);
        applyTheme(next);
        syncRadioGroup('input[name="mw-theme"], input[name="mw-theme-pop"]', next);
      });
    }

    const themeSel = 'input[name="mw-theme"], input[name="mw-theme-pop"]';
    syncRadioGroup(themeSel, savedTheme);
    document.querySelectorAll(themeSel).forEach((r) => {
      r.addEventListener("change", () => {
        if (!r.checked) return;
        localStorage.setItem("antora-theme-mode", r.value);
        applyTheme(r.value);
        syncRadioGroup(themeSel, r.value);
      });
    });

    if (window.matchMedia) {
      const mql = window.matchMedia("(prefers-color-scheme: dark)");
      const onSchemeChange = () => {
        if ((localStorage.getItem("antora-theme-mode") || "system") === "system") {
          applyTheme("system");
        }
      };
      if (typeof mql.addEventListener === "function") mql.addEventListener("change", onSchemeChange);
    }

    const fontSel = 'input[name="mw-font-size"], input[name="mw-font-size-pop"]';
    syncRadioGroup(fontSel, savedSize);
    document.querySelectorAll(fontSel).forEach((r) => {
      r.addEventListener("change", () => {
        if (!r.checked) return;
        localStorage.setItem("mw-font-size", r.value);
        html.classList.remove(
          "vector-feature-custom-font-size-clientpref-0",
          "vector-feature-custom-font-size-clientpref-1",
          "vector-feature-custom-font-size-clientpref-2"
        );
        html.classList.add("vector-feature-custom-font-size-clientpref-" + r.value);
        syncRadioGroup(fontSel, r.value);
      });
    });

    const widthSel = 'input[name="mw-content-width"], input[name="mw-content-width-pop"]';
    syncRadioGroup(widthSel, savedWidth);
    document.querySelectorAll(widthSel).forEach((r) => {
      r.addEventListener("change", () => {
        if (!r.checked) return;
        localStorage.setItem("mw-content-width", r.value);
        html.classList.toggle("vector-feature-limited-width-clientpref-0", r.value === "0");
        syncRadioGroup(widthSel, r.value);
      });
    });

    const stickyToggles = [
      document.getElementById("mw-sticky-tables-toggle"),
      document.getElementById("wiki-modern-sticky-toggle"),
    ].filter(Boolean);
    stickyToggles.forEach((stEl) => {
      stEl.checked = savedSticky !== "off";
      stEl.addEventListener("change", () => {
        const v = stEl.checked ? "on" : "off";
        localStorage.setItem("mw-sticky-tables", v);
        html.setAttribute("data-sticky-tables", v);
        stickyToggles.forEach((other) => {
          other.checked = stEl.checked;
        });
        if (window.AntoraWikiStickyTables) window.AntoraWikiStickyTables.enhance(document);
      });
    });
  }

  function initSidebarTabs() {
    const tabs = Array.from(document.querySelectorAll("[data-sidebar-tab]"));
    const panels = document.querySelectorAll("[data-sidebar-panel]");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.getAttribute("data-sidebar-tab");
        tabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        panels.forEach((p) => {
          p.hidden = p.getAttribute("data-sidebar-panel") !== target;
        });
      });
    });
  }

  function initTocScrollSpy() {
    const links = Array.from(document.querySelectorAll(".vector-toc-list a[href^='#']"));
    if (!links.length || !("IntersectionObserver" in window)) return;
    const map = new Map();
    const targets = [];
    links.forEach((a) => {
      const id = decodeURIComponent(a.getAttribute("href").slice(1));
      const el = document.getElementById(id);
      if (el) {
        map.set(el, a);
        targets.push(el);
      }
    });
    if (!targets.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting);
        if (!vis.length) return;
        vis.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const activeLink = map.get(vis[0].target);
        if (activeLink) {
          links.forEach((l) => l.classList.toggle("is-active", l === activeLink));
        }
      },
      { rootMargin: "-80px 0px -65% 0px", threshold: 0 }
    );
    targets.forEach((t) => io.observe(t));
  }

  function initCollapsibles() {
    document.addEventListener("click", (ev) => {
      const trigger = ev.target.closest("[data-mw-collapse-toggle]");
      if (!trigger) return;
      const box = trigger.closest(".mw-collapsible");
      if (!box) return;
      const collapsed = box.classList.toggle("is-collapsed");
      const btn = box.querySelector(".mw-collapsible-toggle");
      if (btn) btn.textContent = collapsed ? "[show]" : "[hide]";
    });
  }

  function decodeHtml(s) {
    const t = document.createElement("textarea");
    t.innerHTML = String(s || "");
    return t.value;
  }

  function escapeHtml(s) {
    return decodeHtml(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function initUnifiedSearch() {
    const input = document.getElementById("hybrid-search-input");
    const dd = document.getElementById("hybrid-search-dropdown");
    if (!input || !dd) return;
    let timer = null;
    let activeIdx = -1;

    function close() {
      dd.hidden = true;
      activeIdx = -1;
    }

    async function run(q) {
      if (!q.trim()) {
        close();
        return;
      }
      try {
        const res = await fetch("/api/v1/search?q=" + encodeURIComponent(q) + "&limit=8");
        if (!res.ok) return;
        const data = await res.json();
        const wikiHits = (data.wiki || []).slice(0, 4);
        const docsHits = (data.docs || []).slice(0, 4);
        if (!wikiHits.length && !docsHits.length) {
          dd.innerHTML = `<div class="hybrid-search-empty">No matches for <strong>${escapeHtml(q)}</strong>. <a href="/wiki/${encodeURIComponent(q.replace(/ /g, "_"))}?action=edit">Create page &rarr;</a></div>`;
          dd.hidden = false;
          return;
        }
        let html = "";
        if (wikiHits.length) {
          html += `<div class="hybrid-search-group-label">Live Wiki</div>`;
          for (const h of wikiHits) {
            html += `<a class="hybrid-search-hit" href="/wiki/${encodeURIComponent(h.slug)}"><span class="hybrid-search-hit-head"><span class="hybrid-badge hybrid-badge-live">Wiki</span>${escapeHtml(h.title)}</span>${h.snippet ? `<span class="hybrid-search-hit-snippet">${escapeHtml(h.snippet)}</span>` : ""}</a>`;
          }
        }
        if (docsHits.length) {
          html += `<div class="hybrid-search-group-label">Antora 3 Docs</div>`;
          for (const h of docsHits) {
            html += `<a class="hybrid-search-hit" href="${escapeHtml(h.url)}" target="_blank" rel="noopener"><span class="hybrid-search-hit-head"><span class="hybrid-badge hybrid-badge-docs">${escapeHtml(h.component || "Docs")}</span>${escapeHtml(h.title)}</span>${h.snippet ? `<span class="hybrid-search-hit-snippet">${escapeHtml(h.snippet)}</span>` : ""}</a>`;
          }
        }
        html += `<a class="hybrid-search-hit" href="/wiki/Special:Search?q=${encodeURIComponent(q)}"><span class="hybrid-search-hit-head" style="color:var(--hybrid-accent)">Full unified search for &ldquo;${escapeHtml(q)}&rdquo; &rarr;</span></a>`;
        dd.innerHTML = html;
        dd.hidden = false;
        activeIdx = -1;
      } catch {
        // silent offline fallback
      }
    }

    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => run(input.value), 160);
    });

    input.addEventListener("keydown", (ev) => {
      const items = Array.from(dd.querySelectorAll(".hybrid-search-hit"));
      if (ev.key === "Escape") {
        close();
        input.blur();
      } else if (ev.key === "ArrowDown" && items.length) {
        ev.preventDefault();
        activeIdx = (activeIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle("is-selected", i === activeIdx));
      } else if (ev.key === "ArrowUp" && items.length) {
        ev.preventDefault();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        items.forEach((el, i) => el.classList.toggle("is-selected", i === activeIdx));
      } else if (ev.key === "Enter" && activeIdx >= 0 && items[activeIdx]) {
        ev.preventDefault();
        window.location.href = items[activeIdx].getAttribute("href");
      }
    });

    document.addEventListener("click", (ev) => {
      if (!ev.target.closest(".hybrid-search-wrap")) close();
    });
  }

  function initShortcuts() {
    document.addEventListener("keydown", (ev) => {
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || "");
      if ((ev.key === "k" || ev.key === "K") && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        const input = document.getElementById("hybrid-search-input");
        if (input) input.focus();
      } else if (ev.key === "/" && !inField) {
        ev.preventDefault();
        const input = document.getElementById("hybrid-search-input");
        if (input) input.focus();
      } else if (ev.altKey && ev.shiftKey && ev.key.toLowerCase() === "e") {
        const editLink = document.querySelector("[data-shortcut='edit']");
        if (editLink) window.location.href = editLink.getAttribute("href");
      } else if (ev.altKey && ev.shiftKey && ev.key.toLowerCase() === "h") {
        const histLink = document.querySelector("[data-shortcut='history']");
        if (histLink) window.location.href = histLink.getAttribute("href");
      }
    });
  }

  // WebMCP (mandatory Band A baseline: document.modelContext)
  function initWebMCP() {
    const mc = document.modelContext;
    if (!mc || typeof mc.registerTool !== "function") return;
    const tools = [
      {
        name: "search_hybrid_wiki",
        description: "Search across live wiki pages and ingested Antora 3 documentation.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query string" },
            scope: { type: "string", enum: ["all", "wiki", "docs"], description: "Limit results to wiki, docs, or both" },
          },
          required: ["query"],
        },
        execute: async ({ query, scope }) => {
          const res = await fetch(`/api/v1/search?q=${encodeURIComponent(query)}&scope=${encodeURIComponent(scope || "all")}`);
          return res.json();
        },
      },
      {
        name: "get_wiki_page",
        description: "Fetch a wiki page's metadata and raw source text by title.",
        inputSchema: {
          type: "object",
          properties: { title: { type: "string", description: "Wiki page title (e.g., Main_Page)" } },
          required: ["title"],
        },
        execute: async ({ title }) => {
          const res = await fetch(`/api/v1/pages/${encodeURIComponent(title)}`);
          return res.json();
        },
      },
      {
        name: "get_site_entrypoints",
        description: "List primary navigation entry points for this hybrid Antora + Wiki site.",
        inputSchema: { type: "object", properties: {} },
        execute: async () => ({
          mainPage: "/wiki/Main_Page",
          search: "/wiki/Special:Search",
          recentChanges: "/wiki/Special:RecentChanges",
          antoraBridge: "/wiki/Special:AntoraBridge",
          settings: "/wiki/Special:Settings",
          apiSandbox: "/wiki/Special:ApiSandbox",
          openApi: "/api/v1/openapi.json",
          login: "/wiki/Special:Login",
        }),
      },
      {
        name: "set_wiki_ui_skin",
        description: "Switch the wiki interface theme between 'modern' and 'classic' (MediaWiki Vector 2022).",
        inputSchema: {
          type: "object",
          properties: {
            skin: { type: "string", enum: ["modern", "classic"], description: "Target UI skin" },
          },
          required: ["skin"],
        },
        execute: async ({ skin }) => {
          applyUiSkin(skin, { animate: true, persist: true });
          return { ok: true, skin: normalizeSkin(skin) || "modern" };
        },
      },
    ];
    for (const t of tools) {
      try {
        mc.registerTool(t);
      } catch {
        // Ignore duplicate registrations on soft nav
      }
    }
  }

  function initTopbarHeightSync() {
    const topbar = document.querySelector(".hybrid-topbar");
    if (!topbar) return;
    let lastHeight = 0;

    function sync() {
      const h = Math.ceil(topbar.getBoundingClientRect().height);
      if (h > 0 && h !== lastHeight) {
        lastHeight = h;
        document.documentElement.style.setProperty("--hybrid-sticky-top", h + "px");
        document.documentElement.style.setProperty("--mw-sticky-header-offset", h + "px");
        if (window.AntoraWikiStickyTables) {
          window.AntoraWikiStickyTables.enhance(document);
        }
      }
    }

    sync();
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(sync);
      ro.observe(topbar);
    } else {
      window.addEventListener("resize", sync, { passive: true });
    }
  }

  function boot() {
    initUiSkin();
    initAppearance();
    initTopbarHeightSync();
    initPrefsPopover();
    initSidebarDrawer();
    initSidebarTabs();
    initTocScrollSpy();
    initCollapsibles();
    initUnifiedSearch();
    initShortcuts();
    initWebMCP();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
