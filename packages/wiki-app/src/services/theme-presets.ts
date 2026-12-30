export interface PartnerOrgLink {
  name: string;
  url: string;
}

export interface ModernPresetMeta {
  presetKey: "devcentr" | "antora-supplemental";
  eyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  searchPlaceholder: string;
  brandMarkSvg: string;
  heroBackdropSvg: string;
}

const ANTORA_SUPPLEMENTAL_CSS = `
:root {
  /* Antora Supplemental — Botanical Paper & Forest Leaf Green */
  --hybrid-canvas: #f3faf5;
  --hybrid-elevated: #ffffff;
  --hybrid-surface-subtle: #e8f4ec;
  --hybrid-ink: #14261a;
  --hybrid-ink-muted: #3d5a45;
  --hybrid-border: #c8e6c9;
  --hybrid-border-strong: #a5d6a7;
  --hybrid-accent: #1b5e20;
  --hybrid-accent-hover: #2e7d32;
  --hybrid-accent-soft: rgba(27, 94, 32, 0.10);
  --hybrid-accent-ring: rgba(27, 94, 32, 0.28);
  --hybrid-brand-grad: linear-gradient(135deg, #1b5e20, #2e7d32);
  --hybrid-brand-fg: #f4fbf6;
  --hybrid-btn-primary-bg: #1b5e20;
  --hybrid-btn-primary-hover-bg: #2e7d32;
  --hybrid-btn-primary-fg: #f4fbf6;
  --hybrid-switcher-active-bg: #ffffff;
  --hybrid-switcher-active-fg: #1b5e20;
  --hybrid-status-live-bg: rgba(27, 94, 32, 0.11);
  --hybrid-status-live-fg: #1b5e20;

  --color-emphasized: #0d1a12;
  --color-base: #14261a;
  --color-subtle: #3d5a45;
  --color-progressive: #1b5e20;
  --color-progressive--hover: #2e7d32;
  --color-progressive--active: #144718;
  --color-success: #1b5e20;
  --border-color-progressive: #1b5e20;
  --border-color-subtle: #c8e6c9;
  --border-color-muted: #dcedc8;
  --background-color-base: #ffffff;
  --background-color-neutral: #e4f2e8;
  --background-color-neutral-subtle: #f3faf5;
  --background-color-progressive-subtle: #e4f2e8;
  --background-color-success-subtle: #e4f2e8;
}

html[data-ui-skin="modern"] {
  --modern-canvas: #f3faf5;
  --modern-elevated: #ffffff;
  --modern-muted: #eaf5ed;
  --modern-border: #c8e6c9;
  --modern-border-strong: #9ccc9f;
  --modern-hero-wash: radial-gradient(60% 85% at 12% 0%, rgba(27, 94, 32, 0.11), transparent 62%),
    radial-gradient(46% 62% at 88% 12%, rgba(76, 175, 80, 0.08), transparent 60%);
  --modern-hero-btn-base: #1b5e20;
  --modern-hero-btn-hover: #144718;
  --modern-hero-conic: conic-gradient(
    from 0deg at 0% 72%,
    rgba(13, 48, 18, 0.5) 0deg,
    rgba(46, 125, 50, 0.48) 58deg,
    rgba(129, 199, 132, 0.52) 114deg,
    rgba(13, 48, 18, 0.24) 170deg,
    transparent 192deg
  );
  --modern-hero-radial: radial-gradient(
    ellipse 82% 138% at 84% 50%,
    rgba(13, 42, 22, 0.44) 0%,
    rgba(46, 125, 50, 0.36) 28%,
    rgba(102, 187, 106, 0.48) 48%,
    rgba(46, 125, 50, 0.22) 68%,
    transparent 86%
  );
  --modern-mark-bg: linear-gradient(145deg, #2e7d32, #1b5e20);
  --modern-mark-fg: #f4fbf6;
  --modern-card-accent: #1b5e20;
}

html.dark-theme,
html.skin-theme-clientpref-night {
  --hybrid-canvas: #0d1a12;
  --hybrid-elevated: #142a1c;
  --hybrid-surface-subtle: #152620;
  --hybrid-ink: #d8ecd9;
  --hybrid-ink-muted: #9bb89d;
  --hybrid-border: rgba(46, 125, 50, 0.45);
  --hybrid-border-strong: rgba(129, 199, 132, 0.45);
  --hybrid-accent: #81c784;
  --hybrid-accent-hover: #a5d6a7;
  --hybrid-accent-soft: rgba(129, 199, 132, 0.14);
  --hybrid-accent-ring: rgba(129, 199, 132, 0.32);
  --hybrid-brand-grad: linear-gradient(135deg, #2e7d32, #81c784);
  --hybrid-brand-fg: #0d1a12;
  --hybrid-btn-primary-bg: #81c784;
  --hybrid-btn-primary-hover-bg: #a5d6a7;
  --hybrid-btn-primary-fg: #0d1a12;
  --hybrid-switcher-active-bg: #1b3624;
  --hybrid-switcher-active-fg: #a5d6a7;
  --hybrid-status-live-bg: rgba(129, 199, 132, 0.16);
  --hybrid-status-live-fg: #a5d6a7;

  --color-emphasized: #e8f5e9;
  --color-base: #d8ecd9;
  --color-subtle: #9bb89d;
  --color-progressive: #81c784;
  --color-progressive--hover: #a5d6a7;
  --color-progressive--active: #c8e6c9;
  --color-success: #81c784;
  --border-color-progressive: #81c784;
  --border-color-base: #3b6344;
  --border-color-subtle: rgba(46, 125, 50, 0.45);
  --border-color-muted: rgba(46, 125, 50, 0.30);
  --background-color-base: #142a1c;
  --background-color-neutral: #1a3322;
  --background-color-neutral-subtle: #112217;
  --background-color-progressive-subtle: rgba(129, 199, 132, 0.14);
  --background-color-success-subtle: rgba(129, 199, 132, 0.14);
}

html[data-ui-skin="modern"].dark-theme,
html[data-ui-skin="modern"].skin-theme-clientpref-night {
  --modern-canvas: #0c1710;
  --modern-elevated: #14261a;
  --modern-muted: #193122;
  --modern-border: rgba(129, 199, 132, 0.22);
  --modern-border-strong: rgba(129, 199, 132, 0.38);
  --modern-hero-wash: radial-gradient(60% 84% at 12% 0%, rgba(129, 199, 132, 0.18), transparent 64%),
    radial-gradient(46% 62% at 88% 12%, rgba(46, 125, 50, 0.14), transparent 60%);
  --modern-hero-btn-base: #1b5e20;
  --modern-hero-btn-hover: #256f2a;
  --modern-mark-bg: linear-gradient(145deg, #43a047, #81c784);
  --modern-mark-fg: #0b1a10;
}
`.trim();

const DEVCENTR_CSS = `
:root {
  /* DevCentr — Slate & Teal */
  --hybrid-canvas: #f3f5f8;
  --hybrid-elevated: #ffffff;
  --hybrid-surface-subtle: #f8f9fb;
  --hybrid-ink: #141820;
  --hybrid-ink-muted: #5a6270;
  --hybrid-border: #d9dee7;
  --hybrid-border-strong: #c2cad6;
  --hybrid-accent: #127266;
  --hybrid-accent-hover: #0f766e;
  --hybrid-accent-soft: rgba(18, 114, 102, 0.08);
  --hybrid-accent-ring: rgba(18, 114, 102, 0.28);
  --hybrid-brand-grad: linear-gradient(135deg, #127266, #0d9488);
  --hybrid-brand-fg: #ffffff;
  --hybrid-btn-primary-bg: #127266;
  --hybrid-btn-primary-hover-bg: #0f766e;
  --hybrid-btn-primary-fg: #ffffff;
  --hybrid-switcher-active-bg: #ffffff;
  --hybrid-switcher-active-fg: #127266;
  --hybrid-status-live-bg: rgba(18, 114, 102, 0.11);
  --hybrid-status-live-fg: #0d5a50;

  --color-progressive: #0e6f64;
  --color-progressive--hover: #0a584f;
  --color-progressive--active: #08443d;
  --border-color-progressive: #127266;
}

html[data-ui-skin="modern"] {
  --modern-canvas: #f5f7f9;
  --modern-elevated: #ffffff;
  --modern-muted: #edf1f5;
  --modern-border: #d9e0e8;
  --modern-border-strong: #bcc6d3;
  --modern-hero-wash: radial-gradient(60% 85% at 12% 0%, rgba(18, 114, 102, 0.10), transparent 62%),
    radial-gradient(46% 62% at 88% 12%, rgba(13, 148, 136, 0.07), transparent 60%);
  --modern-hero-btn-base: #0f5f55;
  --modern-hero-btn-hover: #0c4d45;
  --modern-hero-conic: conic-gradient(
    from 0deg at 0% 72%,
    rgba(6, 52, 46, 0.5) 0deg,
    rgba(20, 184, 166, 0.46) 58deg,
    rgba(94, 234, 212, 0.55) 114deg,
    rgba(6, 52, 46, 0.24) 170deg,
    transparent 192deg
  );
  --modern-hero-radial: radial-gradient(
    ellipse 82% 138% at 84% 50%,
    rgba(8, 46, 54, 0.44) 0%,
    rgba(13, 148, 136, 0.36) 28%,
    rgba(45, 212, 191, 0.52) 48%,
    rgba(13, 148, 136, 0.22) 68%,
    transparent 86%
  );
  --modern-mark-bg: linear-gradient(145deg, #2a3444, #1b2430);
  --modern-mark-fg: #5eead4;
  --modern-card-accent: #127266;
}

html.dark-theme,
html.skin-theme-clientpref-night {
  --hybrid-canvas: #0b0e13;
  --hybrid-elevated: #141a22;
  --hybrid-surface-subtle: #19212c;
  --hybrid-ink: #e8ebf0;
  --hybrid-ink-muted: #9aa3b2;
  --hybrid-border: rgba(255, 255, 255, 0.10);
  --hybrid-border-strong: rgba(255, 255, 255, 0.19);
  --hybrid-accent: #2dd4bf;
  --hybrid-accent-hover: #5eead4;
  --hybrid-accent-soft: rgba(45, 212, 191, 0.13);
  --hybrid-accent-ring: rgba(45, 212, 191, 0.32);
  --hybrid-brand-grad: linear-gradient(135deg, #14b8a6, #2dd4bf);
  --hybrid-brand-fg: #06211e;
  --hybrid-btn-primary-bg: #2dd4bf;
  --hybrid-btn-primary-hover-bg: #5eead4;
  --hybrid-btn-primary-fg: #05201c;
  --hybrid-switcher-active-bg: #1f2d3d;
  --hybrid-switcher-active-fg: #5eead4;
  --hybrid-status-live-bg: rgba(45, 212, 191, 0.14);
  --hybrid-status-live-fg: #5eead4;

  --color-progressive: #2dd4bf;
  --color-progressive--hover: #5eead4;
  --color-progressive--active: #99f6e4;
  --border-color-progressive: #2dd4bf;
}

html[data-ui-skin="modern"].dark-theme,
html[data-ui-skin="modern"].skin-theme-clientpref-night {
  --modern-canvas: #0d1117;
  --modern-elevated: #161c24;
  --modern-muted: #1e2631;
  --modern-border: rgba(255, 255, 255, 0.10);
  --modern-border-strong: rgba(255, 255, 255, 0.19);
  --modern-hero-wash: radial-gradient(60% 84% at 12% 0%, rgba(45, 212, 191, 0.17), transparent 64%),
    radial-gradient(46% 62% at 88% 12%, rgba(255, 255, 255, 0.04), transparent 60%);
  --modern-hero-btn-base: #0d5e55;
  --modern-hero-btn-hover: #0f766e;
  --modern-mark-bg: linear-gradient(145deg, #222d3c, #141a22);
  --modern-mark-fg: #2dd4bf;
}

html[data-theme-preset="devcentr"] .hybrid-brand-mark,
html[data-theme-preset="devcentr"].dark-theme .hybrid-brand-mark,
html[data-theme-preset="devcentr"].skin-theme-clientpref-night .hybrid-brand-mark,
html[data-theme-preset="devcentr"][data-ui-skin="modern"] .hybrid-brand-mark {
  background: transparent;
  box-shadow: none;
  border-radius: 0;
}

html[data-theme-preset="devcentr"] .hybrid-brand-mark svg,
html[data-theme-preset="devcentr"][data-ui-skin="modern"] .hybrid-brand-mark svg {
  width: 100%;
  height: 100%;
  display: block;
}
`.trim();

const DEVCENTR_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" aria-hidden="true"><defs><linearGradient id="dc-brand-arc" x1="14" y1="108" x2="108" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0F766E"/><stop offset="55%" stop-color="#0D9488"/><stop offset="100%" stop-color="#14B8A6"/></linearGradient><linearGradient id="dc-brand-hub" x1="47" y1="47" x2="81" y2="81" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#2DD4BF"/><stop offset="100%" stop-color="#0D9488"/></linearGradient><linearGradient id="dc-brand-node" x1="100" y1="55" x2="118" y2="73" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#2DD4BF"/><stop offset="100%" stop-color="#14B8A6"/></linearGradient></defs><path fill="url(#dc-brand-arc)" d="M104.13 27.87 A54 54 0 1 0 104.13 100.13 A9 9 0 0 0 90.75 88.09 A36 36 0 1 1 90.75 39.91 A9 9 0 0 0 104.13 27.87 Z"/><circle cx="109" cy="64" r="9" fill="url(#dc-brand-node)"/><rect x="47" y="47" width="34" height="34" rx="6" transform="rotate(45 64 64)" fill="url(#dc-brand-hub)"/></svg>`;

const DEVCENTR_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="DevCentr">
  <title>DevCentr — Orbital Core (Glyph)</title>
  <defs>
    <linearGradient id="dcA-arc" x1="14" y1="108" x2="108" y2="20" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0F766E"/>
      <stop offset="55%" stop-color="#0D9488"/>
      <stop offset="100%" stop-color="#14B8A6"/>
    </linearGradient>
    <linearGradient id="dcA-hub" x1="47" y1="47" x2="81" y2="81" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2DD4BF"/>
      <stop offset="100%" stop-color="#0D9488"/>
    </linearGradient>
    <linearGradient id="dcA-node" x1="100" y1="55" x2="118" y2="73" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2DD4BF"/>
      <stop offset="100%" stop-color="#14B8A6"/>
    </linearGradient>
  </defs>
  <!-- Open orbital C-arc (R_mid=45, thickness=18, gap ±42° centered at 3 o'clock, rounded caps r=9) -->
  <path fill="url(#dcA-arc)" d="M104.13 27.87 A54 54 0 1 0 104.13 100.13 A9 9 0 0 0 90.75 88.09 A36 36 0 1 1 90.75 39.91 A9 9 0 0 0 104.13 27.87 Z"/>
  <!-- Anchored satellite node on exact orbit radius R_mid=45 -->
  <circle cx="109" cy="64" r="9" fill="url(#dcA-node)"/>
  <!-- Center-of-gravity rotated diamond hub -->
  <rect x="47" y="47" width="34" height="34" rx="6" transform="rotate(45 64 64)" fill="url(#dcA-hub)"/>
</svg>`;

const ANTORA_FAVICON_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="antora-supplemental">
  <!-- Stacked pages + leaf: supplemental docs tooling around Antora -->
  <rect x="11" y="12" width="28" height="36" rx="4.5" fill="#81C784"/>
  <rect x="19" y="18" width="28" height="36" rx="4.5" fill="#F3FAF5" stroke="#1B5E20" stroke-width="2.25"/>
  <path stroke="#2E7D32" stroke-width="2.5" stroke-linecap="round" fill="none"
        d="M26.5 28.5h13.5M26.5 35h11M26.5 41.5h7.5"/>
  <!-- Leaf accent (supplemental growth) -->
  <path fill="#1B5E20"
        d="M44 14c8.5 2.2 13.5 9.2 12.2 16.8-6.5-.6-12.4-4.8-15.2-11.2 3.2-2.4 6.5-4.2 10-5-3.6.4-7 1.5-9.8 3.4C41.4 16.4 42.2 14.8 44 14z"/>
  <path fill="#A5D6A7"
        d="M41.8 30.5c2.4-4.6 6.8-7.8 11.8-9-1.6 5.8-6 10.2-11.8 12.2-.5-1.1-.5-2.1 0-3.2z"/>
</svg>`;

const DEVCENTR_BACKDROP_SVG = `<svg viewBox="0 0 1200 320" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true"><g stroke="var(--hybrid-accent)" stroke-width="1" opacity="0.22"><path d="M0 64H1200M0 128H1200M0 192H1200M0 256H1200"/><path d="M120 0V320M240 0V320M360 0V320M480 0V320M600 0V320M720 0V320M840 0V320M960 0V320M1080 0V320"/></g><g stroke="var(--hybrid-accent)" stroke-width="1.6" stroke-linecap="round" opacity="0.45"><path d="M600 128L720 64L840 128L960 64L1080 128"/><path d="M720 64L720 192L840 256L960 192L1080 128"/><path d="M840 128L840 256M600 128L720 192"/></g><g fill="var(--hybrid-accent)" opacity="0.55"><circle cx="600" cy="128" r="4"/><circle cx="720" cy="64" r="5"/><circle cx="840" cy="128" r="6"/><circle cx="960" cy="64" r="4.5"/><circle cx="1080" cy="128" r="5"/><circle cx="720" cy="192" r="4.5"/><circle cx="840" cy="256" r="4"/><circle cx="960" cy="192" r="5"/></g></svg>`;

const ANTORA_MARK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20c4.5-1.5 7.5-6 7.5-12-4.5.5-8.5 3-10.5 7.5"/><path d="M12 20c-4.5-1.5-7.5-6-7.5-12 3.2.4 6.2 1.8 8.2 4.2"/><path d="M12 20V8"/></svg>`;

const ANTORA_BACKDROP_SVG = `<svg viewBox="0 0 1200 320" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true"><g stroke="var(--hybrid-accent)" stroke-width="1.35" stroke-linecap="round" opacity="0.32"><path d="M580 260C670 190 760 130 920 90C1020 65 1110 72 1190 48"/><path d="M680 280C760 195 850 165 980 150C1060 140 1125 112 1195 88"/><path d="M740 40C790 105 830 145 920 90"/><path d="M860 165C900 195 950 215 1030 220"/><path d="M980 150C1005 110 1045 86 1105 70"/></g><g fill="var(--hybrid-accent)" opacity="0.45"><circle cx="740" cy="40" r="4.5"/><circle cx="920" cy="90" r="6"/><circle cx="980" cy="150" r="5"/><circle cx="860" cy="165" r="4"/><circle cx="1030" cy="220" r="4.5"/><circle cx="1105" cy="70" r="5"/></g></svg>`;

export function getThemePresetKey(preset?: string): "devcentr" | "antora-supplemental" {
  const key = (preset || "devcentr").trim().toLowerCase();
  if (key === "antora-supplemental" || key === "antora") {
    return "antora-supplemental";
  }
  return "devcentr";
}

export function getModernPresetMeta(preset?: string): ModernPresetMeta {
  const key = getThemePresetKey(preset);
  if (key === "antora-supplemental") {
    return {
      presetKey: "antora-supplemental",
      eyebrow: "ANTORA SUPPLEMENTAL WIKI",
      heroTitle: "Antora 3 extensions and reference, mapped.",
      heroSubtitle:
        "Fast-moving extension matrices, templates, and hybrid bridge catalogs in SQLite/D1 beside normative Git-backed Antora 3 documentation.",
      searchPlaceholder: "Try Facto Stack, Sticky Headers, Wikitext, Valentus…",
      brandMarkSvg: ANTORA_MARK_SVG,
      heroBackdropSvg: ANTORA_BACKDROP_SVG,
    };
  }
  return {
    presetKey: "devcentr",
    eyebrow: "DEVCENTR LIVING REFERENCE",
    heroTitle: "Developer references, continuously updated.",
    heroSubtitle:
      "Curated tool catalogs, vendor matrices, and living engineering references backed by SQLite/D1 beside normative Antora 3 docs.",
    searchPlaceholder: "Try Windows PATH, GPU API, Package Registries…",
    brandMarkSvg: DEVCENTR_MARK_SVG,
    heroBackdropSvg: DEVCENTR_BACKDROP_SVG,
  };
}

export function getThemePresetCss(preset?: string): string {
  const key = getThemePresetKey(preset);
  if (key === "antora-supplemental") {
    return ANTORA_SUPPLEMENTAL_CSS;
  }
  return DEVCENTR_CSS;
}

export function getFaviconSvg(preset?: string): string {
  const key = getThemePresetKey(preset);
  if (key === "antora-supplemental") {
    return ANTORA_FAVICON_SVG;
  }
  return DEVCENTR_FAVICON_SVG;
}

export function getPartnerOrgLinks(orgKey?: string): PartnerOrgLink[] {
  const key = (orgKey || "antora-supplemental").trim().toLowerCase();
  const all: Array<{ key: string; name: string; url: string }> = [
    { key: "devcentr", name: "DevCentr", url: "https://devcentr.org" },
    { key: "antora-supplemental", name: "Antora Supplemental", url: "https://antora-supplemental.org/" },
    { key: "freecli", name: "FreeCLI", url: "https://freecli.github.io/" },
    { key: "hci-nerdz", name: "HCI Nerdz", url: "https://hci-nerdz.github.io/" },
    { key: "desktop-tooling", name: "Desktop Tooling", url: "https://desktop-tooling.github.io/" },
    { key: "dlang-supplemental", name: "dlang-supplemental", url: "https://github.com/dlang-supplemental" },
  ];
  return all.filter((o) => o.key !== key).map(({ name, url }) => ({ name, url }));
}
