import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
execSync("pnpm exec antora antora-playbook.yml", { cwd: here, stdio: "inherit" });
const manifest = join(here, "build/site/_/wiki-bridge/manifest.json");
if (!existsSync(manifest)) {
  console.error("Expected manifest not generated:", manifest);
  process.exit(1);
}
console.log("[demo-antora] Built real Antora 3 site + _/wiki-bridge/manifest.json");
