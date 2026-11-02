import { emptyMemory, type SeriesMemory } from "@lt/core";
import { getJson, putText } from "./store";

/** Story memory lives in the store (.private/ by default, gitignored): it is the reader's data, never committed. */
const key = (ns: string, seriesId: string) => `memory/${safe(ns)}/${safe(seriesId)}.json`;
const safe = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, "_");

export async function loadMemory(ns: string, seriesId: string, title: string): Promise<SeriesMemory> {
  return getJson<SeriesMemory>(key(ns, seriesId), emptyMemory(seriesId, title));
}

export async function saveMemory(ns: string, mem: SeriesMemory): Promise<void> {
  await putText(key(ns, mem.seriesId), JSON.stringify(mem, null, 1));
}
