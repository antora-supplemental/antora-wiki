/*
 * Progressive Enhancement for Sticky Table Headers & MediaWiki Table Sorting
 * Handles:
 *   - Hoisting contiguous leading all-<th> rows into <thead> (respecting rowspan)
 *   - Multi-row sticky header cumulative top offsets (--mw-sticky-row-offset)
 *   - Overflowing wide tables: synchronized fixed header overlay tracking scrollLeft
 *   - Client-side .sortable sorting (numeric, ISO date, string, data-sort-value)
 *   - Re-entrancy safe for dynamic preview renders & SoftNav transitions
 */
(function () {
  "use strict";

  function isStickyTarget(table) {
    if (table.classList.contains("no-sticky-header") || table.closest(".infobox, .navbox, .mw-diff")) {
      return false;
    }
    if (table.classList.contains("sticky-header") || table.classList.contains("mw-sticky-header")) {
      return true;
    }
    if (table.getAttribute("data-sticky-header") === "true") {
      return true;
    }
    if (table.classList.contains("wikitable")) {
      const mode = document.documentElement.getAttribute("data-sticky-tables");
      return mode !== "off";
    }
    return false;
  }

  function hoistThead(table) {
    if (table.querySelector(":scope > thead")) return;
    const tbody = table.querySelector(":scope > tbody");
    if (!tbody) return;
    const rows = Array.from(tbody.querySelectorAll(":scope > tr"));
    if (!rows.length) return;

    const headerRows = [];
    let pendingRowSpans = 0;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const cells = Array.from(row.children).filter((el) => el.tagName === "TH" || el.tagName === "TD");
      if (!cells.length) break;
      const allTh = cells.every((c) => c.tagName === "TH");
      if (allTh || pendingRowSpans > 0) {
        if (!allTh) break;
        headerRows.push(row);
        let maxSpan = 1;
        for (const c of cells) {
          const rs = parseInt(c.getAttribute("rowspan") || "1", 10);
          if (rs > maxSpan) maxSpan = rs;
        }
        pendingRowSpans = Math.max(pendingRowSpans - 1, maxSpan - 1);
      } else {
        break;
      }
    }

    if (!headerRows.length || headerRows.length === rows.length) return;

    const thead = document.createElement("thead");
    for (const row of headerRows) {
      for (const cell of row.querySelectorAll(":scope > th")) {
        if (!cell.hasAttribute("scope")) cell.setAttribute("scope", "col");
      }
      thead.appendChild(row);
    }
    tbody.parentNode.insertBefore(thead, tbody);
  }

  function updateRowOffsets(table) {
    const thead = table.querySelector(":scope > thead");
    if (!thead) return;
    const rows = Array.from(thead.querySelectorAll(":scope > tr"));
    let offset = 0;
    for (const row of rows) {
      for (const th of row.querySelectorAll(":scope > th, :scope > td")) {
        th.style.setProperty("--mw-sticky-row-offset", offset + "px");
      }
      offset += row.getBoundingClientRect().height;
    }
  }

  function parseCellValue(td) {
    const explicit = td.getAttribute("data-sort-value");
    const raw = (explicit !== null ? explicit : td.textContent || "").trim();
    const numStr = raw.replace(/[$,%\s,]/g, "");
    if (/^-?\d+(\.\d+)?$/.test(numStr) && numStr.length > 0) {
      return { kind: "num", val: parseFloat(numStr), raw };
    }
    const iso = Date.parse(raw);
    if (/^\d{4}-\d{2}-\d{2}/.test(raw) && !Number.isNaN(iso)) {
      return { kind: "num", val: iso, raw };
    }
    return { kind: "str", val: raw.toLowerCase(), raw };
  }

  function initSortable(table) {
    if (!table.classList.contains("sortable") || table.dataset.mwSortReady === "1") return;
    const thead = table.querySelector(":scope > thead");
    const tbody = table.querySelector(":scope > tbody");
    if (!thead || !tbody) return;
    table.dataset.mwSortReady = "1";

    const headerRows = Array.from(thead.querySelectorAll(":scope > tr"));
    const sortRow = headerRows[headerRows.length - 1];
    if (!sortRow) return;
    const ths = Array.from(sortRow.querySelectorAll(":scope > th"));

    ths.forEach((th, colIdx) => {
      if (th.classList.contains("unsortable")) return;
      th.classList.add("headerSort");
      th.setAttribute("tabindex", "0");
      th.setAttribute("role", "columnheader");
      th.setAttribute("aria-sort", "none");

      const doSort = () => {
        const asc = !th.classList.contains("headerSortUp");
        ths.forEach((other) => {
          other.classList.remove("headerSortUp", "headerSortDown");
          other.setAttribute("aria-sort", "none");
        });
        th.classList.add(asc ? "headerSortUp" : "headerSortDown");
        th.setAttribute("aria-sort", asc ? "ascending" : "descending");

        const rows = Array.from(tbody.querySelectorAll(":scope > tr"));
        const keyed = rows.map((row, idx) => {
          const cell = row.children[colIdx];
          return {
            row,
            idx,
            parsed: cell ? parseCellValue(cell) : { kind: "str", val: "", raw: "" },
          };
        });

        keyed.sort((a, b) => {
          let cmp = 0;
          if (a.parsed.kind === "num" && b.parsed.kind === "num") {
            cmp = a.parsed.val - b.parsed.val;
          } else {
            cmp = String(a.parsed.val).localeCompare(String(b.parsed.val), undefined, { numeric: true });
          }
          if (cmp === 0) cmp = a.idx - b.idx;
          return asc ? cmp : -cmp;
        });

        const frag = document.createDocumentFragment();
        for (const item of keyed) frag.appendChild(item.row);
        tbody.appendChild(frag);
      };

      th.addEventListener("click", doSort);
      th.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          doSort();
        }
      });
    });
  }

  function getStickyTopPx() {
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue("--mw-sticky-header-offset")
      .trim() || getComputedStyle(document.documentElement).getPropertyValue("--hybrid-sticky-top").trim();
    if (!raw) return 52;
    if (raw.endsWith("rem")) {
      const fs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      return parseFloat(raw) * fs;
    }
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : 52;
  }

  const cloneRegistry = [];

  function syncOverflowSticky(table, wrap) {
    const thead = table.querySelector(":scope > thead");
    if (!thead) return;
    const isOverflowing = table.scrollWidth > wrap.clientWidth + 2;
    wrap.classList.toggle("is-overflowing", isOverflowing);

    let entry = cloneRegistry.find((e) => e.table === table);
    if (!isOverflowing) {
      if (entry) entry.bar.hidden = true;
      return;
    }

    if (!entry) {
      const bar = document.createElement("div");
      bar.className = "mw-sticky-clone-bar";
      bar.setAttribute("aria-hidden", "true");
      bar.hidden = true;
      document.body.appendChild(bar);
      entry = { table, wrap, thead, bar, clonedTable: null };
      cloneRegistry.push(entry);
      wrap.addEventListener(
        "scroll",
        () => {
          if (entry.clonedTable) {
            entry.clonedTable.style.transform = `translateX(${-wrap.scrollLeft}px)`;
          }
        },
        { passive: true }
      );
    }

    const cloneTable = document.createElement("table");
    cloneTable.className = table.className.replace(/\bsortable\b/g, "");
    const cloneHead = thead.cloneNode(true);
    cloneTable.appendChild(cloneHead);

    const origCells = Array.from(thead.querySelectorAll("th, td"));
    const cloneCells = Array.from(cloneHead.querySelectorAll("th, td"));
    origCells.forEach((cell, i) => {
      if (cloneCells[i]) {
        const w = cell.getBoundingClientRect().width;
        cloneCells[i].style.width = w + "px";
        cloneCells[i].style.minWidth = w + "px";
        cloneCells[i].style.maxWidth = w + "px";
      }
    });
    cloneTable.style.width = table.getBoundingClientRect().width + "px";
    entry.bar.innerHTML = "";
    entry.bar.appendChild(cloneTable);
    entry.clonedTable = cloneTable;
    positionClone(entry);
  }

  function positionClone(entry) {
    if (!entry.wrap.classList.contains("is-overflowing")) {
      entry.bar.hidden = true;
      return;
    }
    const stickyTop = getStickyTopPx();
    const wrapRect = entry.wrap.getBoundingClientRect();
    const headHeight = entry.thead.getBoundingClientRect().height;
    const shouldShow = wrapRect.top < stickyTop && wrapRect.bottom > stickyTop + headHeight + 8;
    entry.bar.hidden = !shouldShow;
    if (shouldShow) {
      entry.bar.style.top = stickyTop + "px";
      entry.bar.style.left = wrapRect.left + "px";
      entry.bar.style.width = wrapRect.width + "px";
      if (entry.clonedTable) {
        entry.clonedTable.style.transform = `translateX(${-entry.wrap.scrollLeft}px)`;
      }
    }
  }

  function enhanceTables(root) {
    const scope = root || document;
    const tables = scope.querySelectorAll("table.wikitable, table.sticky-header, table.mw-sticky-header, table.mw-diff, .doc table.tableblock");
    tables.forEach((table) => {
      if (table.closest(".mw-sticky-clone-bar")) return;
      hoistThead(table);
      let wrap = table.closest(".mw-table-wrap");
      if (!wrap && table.parentNode) {
        wrap = document.createElement("div");
        wrap.className = "mw-table-wrap";
        table.parentNode.insertBefore(wrap, table);
        wrap.appendChild(table);
      }
      if (isStickyTarget(table)) {
        table.classList.add("mw-sticky-active");
        updateRowOffsets(table);
        if (wrap) syncOverflowSticky(table, wrap);
      }
      initSortable(table);
    });
  }

  let rafPending = false;
  function onScrollOrResize() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      for (const entry of cloneRegistry) positionClone(entry);
    });
  }

  window.addEventListener("scroll", onScrollOrResize, { passive: true });
  window.addEventListener("resize", () => {
    cloneRegistry.forEach((e) => {
      updateRowOffsets(e.table);
      syncOverflowSticky(e.table, e.wrap);
    });
    onScrollOrResize();
  });

  window.AntoraWikiStickyTables = { enhance: enhanceTables };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => enhanceTables(document));
  } else {
    enhanceTables(document);
  }
})();
