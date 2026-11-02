import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReadingPosition } from "@lt/core";
import { env, PRIVATE_DIR, ROOT } from "./env";

export interface GtBubble {
  bubble_id: string;
  reading_order: number;
  bbox: { x: number; y: number; w: number; h: number };
  ja_ocr_truth: string;
  vi_gold_trans: string;
}

export interface DatasetPage {
  id: string;
  /** Which ground-truth folder the page comes from: "local" (DATASET_DIR) or "set1", "set2"… (DATASET_DIRS). */
  set: string;
  root: string;
  title: string;
  seriesId: string;
  file: string;
  size: { w: number; h: number };
  position: ReadingPosition;
  gt: GtBubble[];
}

interface RawPage {
  page_id: string;
  source_title?: string;
  book_title?: string;
  page_index?: number;
  image_file: string;
  image_size: { w: number; h: number };
  bubbles: GtBubble[];
}

let cache: DatasetPage[] | undefined;

/**
 * The demo chapter shipped with the app (demo/ground_truth_benchmark.json): the pages the team presents,
 * read from the images the team repository already holds. Used when DATASET_DIR is not set.
 */
export const DEMO_DATASET_DIR = join(ROOT, "demo");

/** Read-only view of the private ground-truth folder. Nothing here is ever written. */
export async function listPages(): Promise<DatasetPage[]> {
  if (cache) return cache;
  const base = env.datasetDir || (existsSync(join(DEMO_DATASET_DIR, "ground_truth_benchmark.json")) ? DEMO_DATASET_DIR : "");
  if (!base) throw new Error("DATASET_DIR is not set in .env.local");
  // Consecutive spreads around flashbacks for the before/after demo (tools/research/fb_pages.py), when present.
  const flashback = join(PRIVATE_DIR, "datasets", "fb-seq");
  const dirs = [base, ...env.extraDatasetDirs, ...(existsSync(join(flashback, "ground_truth_benchmark.json")) ? [flashback] : [])];
  const out: DatasetPage[] = [];
  for (const [i, root] of dirs.entries()) {
    const raw = JSON.parse(await readFile(join(root, "ground_truth_benchmark.json"), "utf8")) as RawPage[];
    const counters = new Map<string, number>();
    for (const p of raw) {
      const name = p.source_title ?? p.book_title ?? "untitled";
      const seriesId = slug(name);
      const page = p.page_index ?? (counters.get(seriesId) ?? 0) + 1;
      counters.set(seriesId, page);
      if (out.some((x) => x.id === p.page_id)) continue;
      out.push({
        id: p.page_id,
        set: root === flashback ? "flashback" : i === 0 ? "local" : `set${i}`,
        root,
        title: name.replace(/\s*\(Manga109\)\s*/i, "").trim(),
        seriesId,
        file: p.image_file,
        size: p.image_size,
        position: { chapter: 1, page },
        gt: p.bubbles,
      });
    }
  }
  cache = out;
  return cache;
}

export async function getPage(id: string): Promise<DatasetPage> {
  const page = (await listPages()).find((p) => p.id === id);
  if (!page) throw new Error(`Unknown page ${id}`);
  return page;
}

export async function readPageImage(page: DatasetPage): Promise<Buffer> {
  return readFile(join(page.root, page.file));
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(manga109\)/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
