import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

test("demo-antora sources exist and reference wiki-bridge", () => {
  const pb = readFileSync(join(here, "antora-playbook.yml"), "utf8");
  assert.ok(pb.includes("@antora-supplemental/wiki-bridge"));
  assert.ok(existsSync(join(here, "docs/antora.yml")));
});
