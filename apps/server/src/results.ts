import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { PageResult } from "@lt/core";
import { PRIVATE_DIR } from "./env";
import { getJson, putJson } from "./store";

/** Text/geometry results only (no images), in the store (.private/ by default). */
const safe = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, "_");
const key = (ns: string, model: string, pageId: string) => `results/${safe(ns)}/${safe(model)}/${safe(pageId)}.json`;

export async function saveResult(ns: string, r: PageResult): Promise<void> {
  await putJson(key(ns, r.model, r.pageId), r);
}

export async function loadResult(ns: string, model: string, pageId: string): Promise<PageResult | null> {
  return getJson<PageResult | null>(key(ns, model, pageId), null);
}

/** Local files only (evaluation tools); a Redis store is not listed. */
export async function listResults(ns: string): Promise<Array<{ model: string; pages: string[] }>> {
  const base = join(PRIVATE_DIR, "results", safe(ns));
  try {
    const models = await readdir(base);
    return Promise.all(
      models.map(async (m) => ({ model: m, pages: (await readdir(join(base, m))).map((f) => f.replace(/\.json$/, "")) })),
    );
  } catch {
    return [];
  }
}
