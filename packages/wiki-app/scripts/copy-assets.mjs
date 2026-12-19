import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const shellRoot = resolve(appRoot, "../shared-shell");
const pubAssets = join(appRoot, "public/assets");
const shellDest = join(pubAssets, "shell");
const fontsDest = join(pubAssets, "fonts");

mkdirSync(shellDest, { recursive: true });
mkdirSync(fontsDest, { recursive: true });

// Copy shared-shell CSS & JS
for (const sub of ["css", "js"]) {
  const src = join(shellRoot, sub);
  const dst = join(shellDest, sub);
  rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true });
}

// Self-hosted Fontsource fonts (zero Google Fonts CDN critical path)
const fontPackages = [
  { pkg: "@fontsource-variable/source-sans-3", out: "source-sans-3" },
  { pkg: "@fontsource-variable/plus-jakarta-sans", out: "plus-jakarta-sans" },
  { pkg: "@fontsource-variable/newsreader", out: "newsreader" },
  { pkg: "@fontsource/ibm-plex-mono", out: "ibm-plex-mono" },
];

for (const fp of fontPackages) {
  const candidates = [
    join(shellRoot, "node_modules", fp.pkg),
    resolve(appRoot, "../../node_modules", fp.pkg),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    console.warn(`[copy-assets] Font package not found: ${fp.pkg}`);
    continue;
  }
  const target = join(fontsDest, fp.out);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const name of ["index.css", "400.css", "500.css", "600.css", "700.css"]) {
    const srcCss = join(found, name);
    if (existsSync(srcCss)) cpSync(srcCss, join(target, name));
  }
  const filesSrc = join(found, "files");
  if (existsSync(filesSrc)) {
    cpSync(filesSrc, join(target, "files"), { recursive: true });
  }
}

console.log("[copy-assets] Copied shared-shell assets and self-hosted fonts to public/assets/");
