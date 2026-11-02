/**
 * Build the demo seed: translate every page of the demo chapters (demo/ground_truth_benchmark.json) in
 * reading order, once without context ("Trước") and once with the team's context management ("Sau"),
 * then keep the text results and story memory in demo/seed.json so every team member opens the same pages.
 *
 *   npm run demo:prepare                 # Claude Haiku 5.5, about $0.001 a page, twice per page
 *   npm run demo:prepare -- --model deepseek/deepseek-v4.1-flash-1017
 *
 * Needs OPENROUTER_API_KEY in .env.local and the local models (npm run models). Paid calls are logged in
 * .private/ledger.jsonl like any other run. It starts its own server on a spare port with an empty private
 * folder, so the reader's own memory and results are never read or changed. Text and geometry only: no
 * image goes into the seed.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { ROOT } from "@lt/server";

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1]! : fallback;
};
const model = opt("model", "anthropic/claude-haiku-5.5");
const port = Number(opt("port", "8799"));
const DEMO = join(ROOT, "demo");
const BUILD = join(ROOT, ".private", "demo-build");
const SEED = join(DEMO, "seed.json");
const MODES = [
  { mode: "off", ns: "demo~off", label: "Trước (dịch thẳng)" },
  { mode: "team", ns: "demo~team", label: "Sau (giải pháp nhóm)" },
] as const;

interface IndexPage {
  page_id: string;
  source_title?: string;
  book_title?: string;
  page_index?: number;
}
const index = JSON.parse(await readFile(join(DEMO, "ground_truth_benchmark.json"), "utf8")) as IndexPage[];
if (!index.length) throw new Error("demo/ground_truth_benchmark.json has no pages");

await rm(BUILD, { recursive: true, force: true });
await mkdir(BUILD, { recursive: true });
const server = spawn(process.execPath, ["--import", "tsx", join(ROOT, "apps", "server", "src", "main.ts")], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), DATASET_DIR: DEMO, DATASET_DIRS: "", PRIVATE_DIR: BUILD, DEMO_SEED: "", DEMO_PACK_DIR: join(BUILD, "no-pack") },
  stdio: ["ignore", "inherit", "inherit"],
});
const base = `http://127.0.0.1:${port}`;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 120) throw new Error("the build server did not start");
    await new Promise((r) => setTimeout(r, 500));
  }
  // The detector loads in the background; give it the time it needs before the first page.
  await new Promise((r) => setTimeout(r, 4000));

  let usd = 0;
  for (const { mode, ns, label } of MODES) {
    console.log(`\n${label}`);
    for (const page of index) {
      const res = await fetch(`${base}/api/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: page.page_id, model, ns, inpaint: false, reading: "ocr+thumb", contextMode: mode }),
      });
      if (!res.ok || !res.body) throw new Error(`${page.page_id}: HTTP ${res.status} ${await res.text()}`);
      let done: { usage?: { costUsd?: number }; translations: Record<string, unknown>; scene?: { scene: string; score: number } } | undefined;
      let error = "";
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line) as { type: string; result?: typeof done; message?: string };
          if (e.type === "done") done = e.result;
          if (e.type === "error") error = e.message ?? "error";
        }
      }
      if (!done) throw new Error(`${page.page_id} (${mode}): ${error || "no result"}`);
      usd += done.usage?.costUsd ?? 0;
      const scene = done.scene ? `, ${done.scene.scene} (${done.scene.score})` : "";
      console.log(`  ${page.page_id}: ${Object.keys(done.translations).length} lines${scene}, $${(done.usage?.costUsd ?? 0).toFixed(5)}`);
    }
  }

  // One file of { "results/…/page.json": text, "memory/…/series.json": text }, read by store.ts.
  const entries: Record<string, string> = {};
  for (const part of ["results", "memory"]) {
    const dir = join(BUILD, part);
    if (!existsSync(dir)) continue;
    for (const f of (await readdir(dir, { recursive: true, withFileTypes: true })).filter((d) => d.isFile() && d.name.endsWith(".json"))) {
      const abs = join(f.parentPath, f.name);
      entries[relative(BUILD, abs).split(sep).join("/")] = await readFile(abs, "utf8");
    }
  }
  await writeFile(SEED, JSON.stringify(entries, null, 0) + "\n", "utf8");
  // Keep the spend in the project's own ledger, next to every other paid run.
  const ledger = await readFile(join(BUILD, "ledger.jsonl"), "utf8").catch(() => "");
  if (ledger) await appendFile(join(ROOT, ".private", "ledger.jsonl"), ledger, "utf8");
  console.log(`\nSeed written to ${SEED} ($${usd.toFixed(4)} for ${index.length} pages × ${MODES.length} modes).`);
} finally {
  server.kill();
}
