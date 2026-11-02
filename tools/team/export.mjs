// Copy the reader app into the team repository's webapp/ folder, so the team presents the same build.
//
//   node tools/team/export.mjs <path to the team repo checkout>
//
// Allowlist only: source, tests, the pinned lettering font, setup scripts, and the team files kept in
// tools/team/webapp/ (package.json for this subset, README, .env.example, .gitignore, the demo chapter
// index). Never copied: .env*, .private/, models, node_modules, builds, images. The demo seed
// (webapp/demo/seed.json, written by `npm run demo:prepare` inside the team repo) is left as it is.
// Ends with a scan for anything that looks like a key; a hit stops the export with exit code 1.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const team = process.argv[2];
if (!team || !existsSync(join(team, ".git"))) {
  console.error("usage: node tools/team/export.mjs <path to the team repo checkout>");
  process.exit(1);
}
const OUT = join(team, "webapp");

/** Folders replaced as a whole on every export. */
const TREES = [
  "packages/core/src", "packages/core/test", "packages/render/src", "packages/render/test",
  "apps/server/src", "apps/server/test", "apps/demo/src", "apps/demo/static", "apps/demo/public",
];
/** Single files. */
const FILES = [
  "AGENTS.md", "tsconfig.json", "vitest.config.ts",
  "packages/core/package.json", "packages/render/package.json", "apps/server/package.json", "apps/demo/package.json",
  "apps/demo/build.mjs", "tools/setup/fetch-models.ts", "tools/demo/prepare.ts",
];
const BLOCK = /(^|\/)(\.env(?!\.example$)[^/]*|\.private|node_modules|dist|models|artifacts|\.omc)(\/|$)|\.(onnx|gguf|pt|bin|safetensors)$/i;
const ok = (src) => !BLOCK.test(relative(ROOT, src).split(sep).join("/"));

for (const t of TREES) {
  rmSync(join(OUT, t), { recursive: true, force: true });
  cpSync(join(ROOT, t), join(OUT, t), { recursive: true, filter: ok });
}
for (const f of FILES) {
  mkdirSync(dirname(join(OUT, f)), { recursive: true });
  cpSync(join(ROOT, f), join(OUT, f));
}
// Team files win over the copies above (package.json for the subset, README, .env.example, .gitignore, demo index).
cpSync(join(ROOT, "tools", "team", "webapp"), OUT, { recursive: true });

// Nothing that looks like a key may leave this machine.
const KEYISH = /sk-or-v1-[0-9a-f]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}/;
let files = 0;
let bytes = 0;
const hits = [];
const walk = (dir) => {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) {
      if (d.name !== "node_modules") walk(p);
      continue;
    }
    files++;
    bytes += statSync(p).size;
    if (/\.(ts|tsx|js|mjs|json|md|html|css|txt|example|yml|yaml)$|^\.[a-z]+$/i.test(d.name) && KEYISH.test(readFileSync(p, "utf8"))) hits.push(relative(OUT, p));
  }
};
walk(OUT);
if (hits.length) {
  console.error(`Possible secrets, export stopped:\n  ${hits.join("\n  ")}`);
  process.exit(1);
}
console.log(`webapp/ updated: ${files} files, ${(bytes / 1e6).toFixed(1)} MB, no key-like strings.`);
