import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PageResult, PatchData, TranslateEvent } from "@lt/core";
import type { DatasetPage } from "./dataset";
import { ROOT } from "./env";

/**
 * Demo pack: pages translated ahead of time (tools/demo/make-pack.ts) and replayed without any API
 * call, quota or budget, so a demo still works when the model provider, the key or the budget does not.
 * The pack holds page images the team has the right to show (never Manga109) and lives outside Git:
 * DEMO_PACK_DIR, default .private/demo-pack. DEMO_ONLY=1 serves the pack and refuses new translations.
 */
export const DEMO_DIR = process.env.DEMO_PACK_DIR ?? join(ROOT, ".private", "demo-pack");
export const DEMO_ONLY = process.env.DEMO_ONLY === "1";

export interface DemoEvent {
  /** Milliseconds after the request in the original run. */
  t: number;
  e: TranslateEvent;
}

export interface DemoPage {
  id: string;
  file: string;
  size: { w: number; h: number };
  position: { chapter: number; page: number };
  events: DemoEvent[];
}

export interface DemoPack {
  title: string;
  seriesId: string;
  model: string;
  /** Who holds the rights to the images and why the team may show them. */
  rights: string;
  pages: DemoPage[];
}

let pack: Promise<DemoPack | null> | undefined;
export function loadPack(): Promise<DemoPack | null> {
  pack ??= readFile(join(DEMO_DIR, "pack.json"), "utf8")
    .then((t) => JSON.parse(t) as DemoPack)
    .catch(() => null);
  return pack;
}

export const isDemo = (id: string) => id.startsWith("demo:");

const asPage = (p: DemoPack, d: DemoPage): DatasetPage => ({
  id: d.id,
  set: "demo",
  root: DEMO_DIR,
  title: p.title,
  seriesId: p.seriesId,
  file: d.file,
  size: d.size,
  position: d.position,
  gt: [],
});

export async function demoPages(): Promise<DatasetPage[]> {
  const p = await loadPack();
  return p ? p.pages.map((d) => asPage(p, d)) : [];
}

async function demoPage(id: string): Promise<{ pack: DemoPack; page: DemoPage }> {
  const p = await loadPack();
  const page = p?.pages.find((d) => d.id === id);
  if (!p || !page) throw new Error(`Unknown page ${id}`);
  return { pack: p, page };
}

export async function findDemo(id: string): Promise<DatasetPage> {
  const { pack: p, page } = await demoPage(id);
  return asPage(p, page);
}

export const demoBytes = (page: DatasetPage) => readFile(join(DEMO_DIR, page.file));

/** The recorded result of a demo page (the "done" event). */
export async function demoResult(id: string): Promise<PageResult | null> {
  const { page } = await demoPage(id);
  const done = page.events.find((x) => x.e.type === "done")?.e;
  return done?.type === "done" ? done.result : null;
}

export async function demoPatches(id: string): Promise<PatchData[]> {
  const { page } = await demoPage(id);
  return page.events.flatMap((x) => (x.e.type === "patches" ? x.e.patches : []));
}

/** Replay the recorded stream, faster than it ran (at most ~4 s a page) so it still looks live. */
export async function replay(id: string, write: (e: TranslateEvent) => Promise<unknown>, signal?: AbortSignal): Promise<PageResult | null> {
  const { page } = await demoPage(id);
  const last = page.events.at(-1)?.t ?? 0;
  const scale = last > 4000 ? 4000 / last : 1;
  const t0 = Date.now();
  for (const { t, e } of page.events) {
    const wait = t * scale - (Date.now() - t0);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (signal?.aborted) return null;
    await write(e);
  }
  return demoResult(id);
}
