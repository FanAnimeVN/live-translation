import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PRIVATE_DIR, ROOT } from "./env";

/**
 * Where the server keeps text state (invites, quotas, story memory, cached results, the spend total).
 * Never images: uploaded pages stay in process memory (uploads.ts).
 *
 * - "files": .private/ on this machine (default).
 * - "redis": Upstash Redis over its REST API, when KV_REST_API_URL + KV_REST_API_TOKEN (Vercel's Upstash
 *   integration) or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set. A serverless deployment
 *   needs it: each instance has its own short-lived /tmp, so files there are lost between instances.
 */
const REDIS_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "";
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
export const STORE: "redis" | "files" = REDIS_URL && REDIS_TOKEN ? "redis" : "files";
const PREFIX = process.env.STORE_PREFIX ?? "lt:";

async function redis<T>(...command: Array<string | number>): Promise<T> {
  const res = await fetch(REDIS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(`store: ${body.error ?? `HTTP ${res.status}`}`);
  return body.result as T;
}

/**
 * Demo seed (read only): results and story memory recorded for the demo pages (tools/demo/prepare.ts),
 * one JSON file of { key: text } committed with the app so every team member opens the same translated
 * pages without a key. Anything the reader saves goes to PRIVATE_DIR and wins over the seed; the seed
 * itself is never written. DEMO_SEED="" turns it off.
 */
export const SEED_FILE = process.env.DEMO_SEED ?? join(ROOT, "demo", "seed.json");
const SEEDED = /^(results|memory)\//;
let seed: Promise<Map<string, string>> | undefined;
const seedText = (key: string) =>
  (seed ??= SEED_FILE
    ? readFile(SEED_FILE, "utf8").then(
        (t) => new Map(Object.entries(JSON.parse(t) as Record<string, string>)),
        () => new Map<string, string>(),
      )
    : Promise.resolve(new Map<string, string>())).then((m) => m.get(key) ?? null);

/** Keys are relative paths ("memory/ns/series.json"): a file under PRIVATE_DIR, or a Redis key. */
export async function getText(key: string): Promise<string | null> {
  if (STORE === "redis") return redis<string | null>("GET", PREFIX + key);
  const own = await readFile(join(PRIVATE_DIR, key), "utf8").catch(() => null);
  return own != null || !SEEDED.test(key) ? own : seedText(key);
}

export async function putText(key: string, text: string): Promise<void> {
  if (STORE === "redis") return void (await redis("SET", PREFIX + key, text));
  const f = join(PRIVATE_DIR, key);
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, text, "utf8");
}

export async function appendText(key: string, text: string): Promise<void> {
  if (STORE === "redis") return void (await redis("APPEND", PREFIX + key, text));
  const f = join(PRIVATE_DIR, key);
  await mkdir(dirname(f), { recursive: true });
  await appendFile(f, text, "utf8");
}

export async function getJson<T>(key: string, fallback: T): Promise<T> {
  const text = await getText(key);
  if (text == null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export const putJson = (key: string, value: unknown) => putText(key, JSON.stringify(value));

/** A shared running total (the spend). Files: undefined, the caller sums its own log. */
export async function addTotal(key: string, by: number): Promise<number | undefined> {
  if (STORE !== "redis") return undefined;
  return Number(await redis<string>("INCRBYFLOAT", PREFIX + key, by));
}

export async function getTotal(key: string): Promise<number | undefined> {
  if (STORE !== "redis") return undefined;
  return Number((await redis<string | null>("GET", PREFIX + key)) ?? 0);
}
