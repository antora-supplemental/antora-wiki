export interface PartnerOrgLink {
  name: string;
  url: string;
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
`.trim();

export function getThemePresetCss(preset?: string): string {
  const key = (preset || "devcentr").trim().toLowerCase();
  if (key === "antora-supplemental" || key === "antora") {
    return ANTORA_SUPPLEMENTAL_CSS;
  }
  return DEVCENTR_CSS;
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
