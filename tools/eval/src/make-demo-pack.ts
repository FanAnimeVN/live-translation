/**
 * Record a demo pack: translate a few pages once (paid, logged in the ledger, inside BUDGET_USD) and
 * keep every streamed event, so the reader can replay them later with no API call (apps/server/src/demo.ts).
 *
 *   npx tsx tools/eval/src/make-demo-pack.ts --title "Tên truyện" --rights "who owns these pages and why we may show them" page1.jpg page2.png ...
 *
 * Only pages the team may show publicly: the team's own drawings, or works whose licence allows it.
 * Manga109 and the GT folders are refused. Output: .private/demo-pack (images + pack.json), never committed.
 */
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { mergePage, type PatchData, type TextRegion, type TranslateEvent } from "@lt/core";
import { predictInpaint } from "@lt/render";
import { DEFAULT_MODEL, decodeImage, env, inpaintRegions, loadMemory, translatePage } from "@lt/server";
import { DEMO_DIR, type DemoPack, type DemoPage, type DecodedPage } from "@lt/server";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const title = opt("title");
const rights = opt("rights");
const model = opt("model") ?? DEFAULT_MODEL;
const files = args.map((f) => resolve(f));
if (!title || !rights || !files.length) {
  console.error('usage: make-demo-pack.ts --title "..." --rights "..." [--model id] <images...>');
  process.exit(1);
}

const forbidden = [env.datasetDir, ...env.extraDatasetDirs].filter(Boolean).map((d) => resolve(d).toLowerCase());
for (const f of files) {
  const low = f.toLowerCase();
  if (low.includes("manga109") || forbidden.some((d) => low.startsWith(d))) throw new Error(`${f}: Manga109 / dataset pages cannot go into a public demo`);
}

const seriesId = `demo-${title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "truyen"}`;
await rm(DEMO_DIR, { recursive: true, force: true });
await mkdir(DEMO_DIR, { recursive: true });
let memory = await loadMemory("demo-pack-build", seriesId, title);
const pages: DemoPage[] = [];

for (const [i, f] of files.entries()) {
  const bytes = await readFile(f);
  const d = await decodeImage(bytes);
  const id = `demo:${String(i + 1).padStart(3, "0")}`;
  const file = `${String(i + 1).padStart(3, "0")}${extname(f).toLowerCase() || ".jpg"}`;
  await copyFile(f, join(DEMO_DIR, file));
  const position = { chapter: 1, page: i + 1 };
  const events: DemoPage["events"] = [];
  const t0 = performance.now();
  const push = (e: TranslateEvent) => events.push({ t: Math.round(performance.now() - t0), e });
  // Same as /api/translate: reconstruct the art under text while the model reads.
  let speculative: Promise<void> | undefined;
  const onDetected = (decoded: DecodedPage, regions: TextRegion[]) => {
    speculative = (async () => {
      const s0 = performance.now();
      const ids = predictInpaint(decoded.ctx.getImageData(0, 0, decoded.w, decoded.h), regions);
      if (!ids.length) return;
      const patches: PatchData[] = await inpaintRegions(decoded, regions.filter((r) => ids.includes(r.id)), {}, [], regions);
      push({ type: "patches", patches, ms: Math.round(performance.now() - s0) });
    })();
  };
  const result = await translatePage({ id, title, seriesId, position, bytes }, { model, memory, emit: push, onDetected });
  await speculative;
  // "done" goes last so a replay ends with the full result.
  const done = events.findIndex((x) => x.e.type === "done");
  if (done >= 0) events.push(...events.splice(done, 1));
  memory = mergePage(memory, id, position, result.notes, Object.values(result.translations)).memory;
  pages.push({ id, file, size: { w: d.w, h: d.h }, position, events });
  console.log(`${basename(f)} -> ${id}: ${Object.keys(result.translations).length} lines, ${events.length} events, $${(result.usage?.costUsd ?? 0).toFixed(4)}`);
}

const pack: DemoPack = { title, seriesId, model, rights, pages };
await writeFile(join(DEMO_DIR, "pack.json"), JSON.stringify(pack));
console.log(`Demo pack: ${pages.length} pages in ${DEMO_DIR}`);
