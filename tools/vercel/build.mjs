// Build the share-mode reader for Vercel (Build Output API v3), run by `vercel.json` buildCommand.
//
//   static/            the reader UI (index.html, app.js, app.css, fonts)
//   functions/api.func one Node function: the server bundle, onnxruntime + canvas for Linux x64,
//                      the models it runs (pinned revision + SHA-256) and the optional demo pack
//
// Models are downloaded here, not uploaded: a Hobby CLI upload is capped at 100 MB.
// Nothing secret is copied: the OpenRouter key and Redis tokens are Vercel environment variables.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as esbuild from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, ".vercel", "output");
const FUNC = join(OUT, "functions", "api.func");
const CACHE = join(ROOT, "node_modules", ".cache", "lt-models");
const PACK = process.env.DEMO_PACK_SRC ?? join(ROOT, ".private", "demo-pack");

const OCR_REV = "b9868433dbda3ed9ba1357d008599ff4ada873d5";
/** [path inside the function, Hugging Face repo, revision, file in the repo, SHA-256] */
const MODELS = [
  ["artifacts/comparator-models/detector-v4-s_int8.onnx", "ogkalu/comic-text-and-bubble-detector", "16e8a622f91fabc6b5b65c96d32d1183f8843546", "detector-v4-s_int8.onnx", "5fe9e4f576e49d4e7e8b0e029d6d3cdc252abd4694113e1cae120e62c931ea79"],
  ["models/inpaint/migan_pipeline_v2.onnx", "andraniksargsyan/migan", "406830d0fa60666da0071c342ad2fbc8f30c5c64", "migan_pipeline_v2.onnx", "6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b"],
  ...[
    ["onnx/vision_int4.onnx", "1967ecef502e4c1e1e7c512ea0a2e06396b39ded87a8a9cc77bd7db2e981a361"],
    ["onnx/decoder_prefill_int8.onnx", "187a59cb61d3870f1f97c9eb027eb34ff19d023fba801cda113a13870be0b724"],
    ["onnx/decoder_step_int8.onnx", "46640b0b3db77f0f0eef660bbe5dc9126a5e0fb49eb2786b2edba7b0371d9769"],
    ["tokenizer/vocab.json", "681de4eb83154a397af49e2ddae4705041b12a22e16fe00860b829e889e5f47c"],
    ["LICENSE", "186332043e82fcfdbeb0b8e0e8d77b63d97ffa3dd9d91ccf7cef1377d8ab345b"],
  ].map(([f, sha]) => [`models/ocr/baberu/${OCR_REV}/${f}`, "genshiai-daichi/baberu-ocr", OCR_REV, f, sha]),
];

const sha = (b) => createHash("sha256").update(b).digest("hex");
const log = (...a) => console.log("[vercel-build]", ...a);

async function model([dest, repo, rev, file, want]) {
  const target = join(FUNC, dest);
  mkdirSync(dirname(target), { recursive: true });
  // A local copy (this machine's models/) or the build cache, if its hash matches; else download.
  for (const src of [join(ROOT, dest), join(CACHE, want)]) {
    if (existsSync(src) && sha(readFileSync(src)) === want) return cpSync(src, target);
  }
  const res = await fetch(`https://huggingface.co/${repo}/resolve/${rev}/${file}`);
  if (!res.ok) throw new Error(`${repo}/${file}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (sha(bytes) !== want) throw new Error(`${repo}/${file}: checksum mismatch, refusing it`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, want), bytes);
  writeFileSync(target, bytes);
  log(`fetched ${repo}/${file} (${(bytes.length / 1e6).toFixed(1)} MB)`);
}

/** Copy a package into the function, keeping only the Linux x64 native files. */
function pkg(name, keep = () => true) {
  const src = join(ROOT, "node_modules", name);
  if (!existsSync(src)) throw new Error(`${name} is not installed (npm install on Linux x64?)`);
  cpSync(src, join(FUNC, "node_modules", name), { recursive: true, dereference: true, filter: (p) => keep(relative(src, p).split(sep).join("/")) });
}

function size(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((n, d) => n + (d.isDirectory() ? size(join(dir, d.name)) : statSync(join(dir, d.name)).size), 0);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(FUNC, { recursive: true });

// 1. The reader UI, served as static files.
execFileSync(process.execPath, [join(ROOT, "apps", "demo", "build.mjs")], { stdio: "inherit" });
const STATIC = join(OUT, "static");
mkdirSync(join(STATIC, "fonts"), { recursive: true });
cpSync(join(ROOT, "apps", "demo", "static", "index.html"), join(STATIC, "index.html"));
for (const f of readdirSync(join(ROOT, "apps", "demo", "dist"))) if (!f.endsWith(".map")) cpSync(join(ROOT, "apps", "demo", "dist", f), join(STATIC, f));
cpSync(join(ROOT, "apps", "demo", "public", "fonts"), join(STATIC, "fonts"), { recursive: true });

// 2. The server, bundled; native packages stay external and are copied for Linux x64 only.
// On Vercel: Linux x64. A local run of this script (to test the bundle) keeps this machine's binaries.
const LOCAL = !process.env.VERCEL;
const ORT_DIR = LOCAL ? `${process.platform}/${process.arch}` : "linux/x64";
const CANVAS = LOCAL ? readdirSync(join(ROOT, "node_modules", "@napi-rs")).find((d) => d.startsWith("canvas-")) : "canvas-linux-x64-gnu";
const NATIVE = ["onnxruntime-node", "onnxruntime-common", "@napi-rs/canvas", `@napi-rs/${CANVAS}`];
await esbuild.build({
  entryPoints: [join(ROOT, "apps", "server", "src", "vercel.ts")],
  outfile: join(FUNC, "index.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: NATIVE,
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  logLevel: "warning",
});
cpSync(join(ROOT, "apps", "server", "src", "ocr-worker.mjs"), join(FUNC, "ocr-worker.mjs"));
const [os, arch] = ORT_DIR.split("/");
pkg("onnxruntime-node", (p) => !p.startsWith("bin/") || new RegExp(`^bin/napi-v\\d+(/${os}(/${arch}(/.*)?)?)?$`).test(p));
pkg("onnxruntime-common");
pkg("@napi-rs/canvas");
pkg(`@napi-rs/${CANVAS}`);

// 3. Models (pinned, checked) and the demo pack.
await Promise.all(MODELS.map(model));
if (existsSync(join(PACK, "pack.json"))) {
  cpSync(PACK, join(FUNC, "demo-pack"), { recursive: true });
  log(`demo pack: ${JSON.parse(readFileSync(join(PACK, "pack.json"), "utf8")).pages.length} pages`);
} else log("no demo pack (make one with tools/eval/src/make-demo-pack.ts)");

// 4. Function and routing config.
writeFileSync(join(FUNC, ".vc-config.json"), JSON.stringify({
  runtime: "nodejs22.x",
  handler: "index.mjs",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  maxDuration: 300,
}, null, 1));
writeFileSync(join(OUT, "config.json"), JSON.stringify({
  version: 3,
  routes: [
    { src: "/app\\.(js|css)", headers: { "Cache-Control": "no-store" }, continue: true },
    { handle: "filesystem" },
    { src: "/(.*)", dest: "/api" },
  ],
}, null, 1));
log(`function size ${(size(FUNC) / 1e6).toFixed(0)} MB (limit 250 MB uncompressed)`);
