# Submitting Sticky Table Headers to Upstream MediaWiki (Gerrit)

Both patches in this directory were authored against upstream `master` and verified with `git apply --check`:

- `0001-skinning-add-native-sticky-table-headers.patch` (`wikimedia/mediawiki`)
- `0002-vector-2022-expose-sticky-header-offset.patch` (`wikimedia/mediawiki-skins-Vector`)

## Why These Patches Are Minimal & Mergeable

1. **Zero new runtime JS dependency** required for basic single-row `<thead/>` tables — pure CSS `position: sticky` with Codex/skin design tokens (`@background-color-neutral`, `@border-color-base`).
2. **Fixes the `border-collapse: collapse` disappearing-border bug** using inset `box-shadow` borders on sticky `<th>` cells.
3. **Coordinates with Vector 2022's persistent header** cleanly via `--mw-sticky-header-offset: @height-header;` instead of hard-coding magic pixel values in content CSS.
4. **Print-safe**: Resets `position: static; box-shadow: none;` in `content.tables-print.less`.
5. **Opt-in classes**: `.mw-sticky-header` and `.sticky-header` (matching the existing English Wikipedia gadget/template convention).

## Gerrit Submission Commands

### 1. Core (`mediawiki/core`)

```bash
git clone ssh://<gerrit-user>@gerrit.wikimedia.org:29418/mediawiki/core.git
cd core
git checkout -b sticky-table-headers
git apply /path/to/0001-skinning-add-native-sticky-table-headers.patch
git add resources/src/mediawiki.skinning/content.tables.less resources/src/mediawiki.skinning/content.tables-print.less
git commit -m "skinning: Add native sticky header support for wikitables

Adds opt-in .mw-sticky-header and .sticky-header rules for tables with
semantic <thead> headers, preserving collapsed borders via inset
box-shadow and respecting skin-provided --mw-sticky-header-offset.
Resets sticky positioning in print stylesheets.

Bug: T42763"
git review
```

### 2. Vector 2022 (`mediawiki/skins/Vector`)

```bash
git clone ssh://<gerrit-user>@gerrit.wikimedia.org:29418/mediawiki/skins/Vector.git
cd Vector
git checkout -b expose-sticky-header-offset
git apply /path/to/0002-vector-2022-expose-sticky-header-offset.patch
git add resources/skins.vector.styles/layouts/screen.less
git commit -m "styles: Expose --mw-sticky-header-offset for sticky table headers

Allows core and gadget sticky table headers to clear Vector 2022's
persistent header bar cleanly without hard-coded pixel offsets.

Bug: T42763"
git review
```

## Suggested Phabricator Comment (T42763)

> I've submitted two minimal, zero-JS CSS patches to Gerrit enabling native sticky table headers on `.wikitable.mw-sticky-header` / `.wikitable.sticky-header`:
>
> - **mediawiki/core**: adds sticky positioning using Codex tokens (`@background-color-neutral`, `@border-color-base`), preserves collapsed borders using inset `box-shadow`, supports multi-row `--mw-sticky-row-offset`, and resets in print CSS.
> - **mediawiki/skins/Vector**: exposes `--mw-sticky-header-offset: @height-header;` when `.vector-sticky-header-visible` is active on desktop.
>
> Verified against both light and dark modes (Codex tokens) and tested with multi-row `colspan`/`rowspan` headers and sortable tables.
