/**
 * Tune and measure the flashback score (proposal, Algorithm 1) on the team's flashback pages and on
 * other spreads of the same books. Books are split in two: the weights are chosen on one half only
 * and reported on the other. The visual signal stays capped at 2 and the threshold at 3 (slide 10).
 * The text is the dataset's (perfect OCR); the detector only says whether it sits in a bubble.
 * Private output in .private/eval/flashback-tune/.
 *
 *   npx tsx tools/eval/src/flashback-tune.ts --pos <flashback dir> --neg <negatives dir>
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FLASHBACK_WEIGHTS, pageSurround, scoreFlashback, type FlashbackWeights, type PageSurround, type RegionKind } from "@lt/core";
import { decodeImage, detect, PRIVATE_DIR } from "@lt/server";
import { matchRegions } from "./gt";

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const posDir = arg("pos", join(PRIVATE_DIR, "datasets", "oocsng-flashback", "dataset_flashback"));
const negDir = arg("neg", join(PRIVATE_DIR, "datasets", "fb-negatives"));
const out = join(PRIVATE_DIR, "eval", "flashback-tune");
await mkdir(out, { recursive: true });

interface Raw { page_id: string; book_title: string; image_file: string; bubbles: Array<{ bbox: number[]; ja_text: string }> }
interface Row { id: string; book: string; label: boolean; surround: PageSurround; lines: Array<{ kind: RegionKind; ja: string }> }

const cache = join(out, "signals.json");
let rows: Row[];
if (existsSync(cache)) rows = JSON.parse(await readFile(cache, "utf8"));
else {
  rows = [];
  const sets: Array<[string, string, boolean]> = [[posDir, "flashback_benchmark.json", true], [negDir, "negatives.json", false]];
  for (const [dir, file, label] of sets) {
    const raw = JSON.parse(await readFile(join(dir, file), "utf8")) as Raw[];
    for (const p of raw) {
      const d = await decodeImage(await readFile(join(dir, p.image_file)));
      const surround = pageSurround(d.ctx.getImageData(0, 0, d.w, d.h));
      const { regions } = await detect(d);
      const lines = p.bubbles.map((b) => {
        const [x0, y0, x1, y1] = b.bbox;
        return { kind: (matchRegions({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, regions)[0]?.kind ?? "bubble") as RegionKind, ja: b.ja_text };
      });
      rows.push({ id: p.page_id, book: p.book_title, label, surround, lines });
      if (rows.length % 20 === 0) console.log(`${rows.length} pages read`);
    }
  }
  await writeFile(cache, JSON.stringify(rows), "utf8");
}

const half = (b: string) => createHash("sha1").update(b).digest()[0] % 2 === 0;
const dev = rows.filter((r) => half(r.book));
const test = rows.filter((r) => !half(r.book));

function measure(set: Row[], predict: (r: Row) => boolean) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const r of set) {
    const p = predict(r);
    if (p && r.label) tp++;
    else if (p) fp++;
    else if (r.label) fn++;
    else tn++;
  }
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  return { tp, fp, fn, tn, precision, recall, f1: (2 * precision * recall) / Math.max(1e-9, precision + recall) };
}

const byWeights = (w: FlashbackWeights) => (r: Row) => scoreFlashback({ surround: r.surround, lines: r.lines }, w).flashback;
const distance = (w: FlashbackWeights) => Math.abs(w.dark - FLASHBACK_WEIGHTS.dark) + Math.abs(w.narration - FLASHBACK_WEIGHTS.narration) + Math.abs(w.pastInBubble - FLASHBACK_WEIGHTS.pastInBubble) + Math.abs(w.presentIncident - FLASHBACK_WEIGHTS.presentIncident);

let best = FLASHBACK_WEIGHTS;
let bestF1 = -1;
for (const dark of [0, 1, 2])
  for (const narration of [1, 2, 3, 4, 5])
    for (const pastInBubble of [0, -1, -2, -3])
      for (const presentIncident of [0, -1, -2]) {
        const w = { ...FLASHBACK_WEIGHTS, dark, narration, pastInBubble, presentIncident };
        const { f1 } = measure(dev, byWeights(w));
        if (f1 > bestF1 + 1e-9 || (Math.abs(f1 - bestF1) <= 1e-9 && distance(w) < distance(best))) {
          bestF1 = f1;
          best = w;
        }
      }

// Baselines: the picture alone, and a time word anywhere on the page (bubble or caption).
const anyWord = (r: Row) => scoreFlashback({ surround: { ring: 0, gutter: 0, dark: false }, lines: r.lines.map((l) => ({ ...l, kind: "free" as const })) }, { ...FLASHBACK_WEIGHTS, presentIncident: 0 }).flashback;
const methods: Array<[string, (r: Row) => boolean]> = [
  ["dark surround only", (r) => r.surround.dark],
  ["a time word anywhere", anyWord],
  ["initial weights (slide 10)", byWeights(FLASHBACK_WEIGHTS)],
  ["tuned weights", byWeights(best)],
];
const fmt = (m: ReturnType<typeof measure>) => `TP ${m.tp} FP ${m.fp} FN ${m.fn} TN ${m.tn} | P ${m.precision.toFixed(2)} R ${m.recall.toFixed(2)} F1 ${m.f1.toFixed(2)}`;
const report: Record<string, unknown> = {
  pages: rows.length,
  positives: rows.filter((r) => r.label).length,
  books: new Set(rows.map((r) => r.book)).size,
  dev: { pages: dev.length, positives: dev.filter((r) => r.label).length, books: new Set(dev.map((r) => r.book)).size },
  test: { pages: test.length, positives: test.filter((r) => r.label).length, books: new Set(test.map((r) => r.book)).size },
  tuned: best,
  darkOnPositives: rows.filter((r) => r.label && r.surround.dark).length,
  darkOnNegatives: rows.filter((r) => !r.label && r.surround.dark).length,
  results: {},
};
for (const [name, f] of methods) {
  const row = { dev: measure(dev, f), test: measure(test, f) };
  (report.results as Record<string, unknown>)[name] = row;
  console.log(`${name.padEnd(28)} dev  ${fmt(row.dev)}\n${"".padEnd(28)} test ${fmt(row.test)}`);
}
console.log("tuned", JSON.stringify(best), "dark on positives", report.darkOnPositives, "on negatives", report.darkOnNegatives);
console.log(JSON.stringify({ dev: report.dev, test: report.test }));
await writeFile(join(out, "report.json"), JSON.stringify(report, null, 1), "utf8");
