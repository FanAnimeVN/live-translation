/**
 * Where the money goes, from the cost ledger (no API calls):
 *
 *   npx tsx tools/eval/src/cost-report.ts [path/to/ledger.jsonl] [--since 2026-11-01] [--model anthropic/claude-haiku-5.5]
 *
 * Default ledger: .private/ledger.jsonl. Answers, with numbers instead of impressions:
 *  - how many calls one translated page really costs (translate, repair, recall, address revision),
 *    and the pages that needed the most calls (a loop would show up here);
 *  - prompt size per call (p50 / p95 / max) and any call above the 100K long-context tier;
 *  - how much of the prompt the provider served from its cache, and how much was written to it;
 *  - the split of spend between input and output tokens, by purpose.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LONG_CONTEXT_TOKENS } from "@lt/core";
import { MODELS } from "../../../apps/server/src/models";

interface Entry {
  at: string;
  model: string;
  purpose: string;
  pageId?: string;
  ok: boolean;
  costUsd: number;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  estTokens?: number;
  overLongContext?: boolean;
  ms?: number;
  retries?: number;
  error?: string;
}

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? join(process.cwd(), ".private", "ledger.jsonl");
const since = opt("since");
const onlyModel = opt("model");

const q = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const usd = (x: number) => `$${x.toFixed(x < 0.01 ? 5 : 3)}`;
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");

const entries: Entry[] = (await readFile(file, "utf8"))
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l) as Entry)
  .filter((e) => (!since || e.at >= since) && (!onlyModel || e.model === onlyModel));

if (!entries.length) {
  console.log(`No ledger entries in ${file}${since ? ` since ${since}` : ""}${onlyModel ? ` for ${onlyModel}` : ""}.`);
  process.exit(0);
}

const price = (model: string) => MODELS.find((m) => m.id === model);
const total = entries.reduce((s, e) => s + (e.costUsd || 0), 0);
console.log(`Ledger: ${file}`);
console.log(`${entries.length} calls, ${entries.filter((e) => !e.ok).length} failed, ${usd(total)} in all, ${entries[0].at.slice(0, 10)} → ${entries.at(-1)!.at.slice(0, 10)}\n`);

// ---------------------------------------------------------------- by purpose
console.log("By purpose (prompt tokens p50 / p95 / max; cache read = share of prompt tokens served from cache)");
const purposes = [...new Set(entries.map((e) => e.purpose))];
const rows = purposes
  .map((p) => {
    const es = entries.filter((e) => e.purpose === p);
    const pt = es.flatMap((e) => (e.promptTokens ? [e.promptTokens] : []));
    const prompt = pt.reduce((s, x) => s + x, 0);
    const cached = es.reduce((s, e) => s + (e.cachedTokens ?? 0), 0);
    const written = es.reduce((s, e) => s + (e.cacheWriteTokens ?? 0), 0);
    const cost = es.reduce((s, e) => s + (e.costUsd || 0), 0);
    // Output share from list prices: the bill does not split input from output.
    let inUsd = 0;
    let outUsd = 0;
    for (const e of es) {
      const m = price(e.model);
      if (!m) continue;
      inUsd += (((e.promptTokens ?? 0) - (e.cachedTokens ?? 0)) * m.inUsd + (e.cachedTokens ?? 0) * m.inUsd * 0.1) / 1e6;
      outUsd += ((e.completionTokens ?? 0) * m.outUsd) / 1e6;
    }
    return { p, calls: es.length, cost, pt, prompt, cached, written, inUsd, outUsd, out: es.reduce((s, e) => s + (e.completionTokens ?? 0), 0) };
  })
  .sort((a, b) => b.cost - a.cost);
for (const r of rows)
  console.log(
    `  ${r.p.padEnd(16)} ${String(r.calls).padStart(5)} calls  ${usd(r.cost).padStart(9)} (${pct(r.cost, total).padStart(6)})  ` +
      `prompt ${q(r.pt, 0.5)} / ${q(r.pt, 0.95)} / ${Math.max(0, ...r.pt)}  out avg ${Math.round(r.out / Math.max(1, r.calls))}  ` +
      `cache read ${pct(r.cached, r.prompt)}${r.written ? `, written ${pct(r.written, r.prompt)}` : ""}  ` +
      `output share of spend ${pct(r.outUsd, r.inUsd + r.outUsd)}`,
  );

// ---------------------------------------------------------------- long context
const over = entries.filter((e) => e.overLongContext || (e.promptTokens ?? 0) > LONG_CONTEXT_TOKENS);
console.log(`\nCalls above ${LONG_CONTEXT_TOKENS.toLocaleString("en")} prompt tokens: ${over.length}`);
for (const e of over.slice(0, 10)) console.log(`  ${e.at} ${e.purpose} ${e.pageId ?? ""} ${e.promptTokens} tokens ${usd(e.costUsd)}`);

// ---------------------------------------------------------------- calls per page
// A page is one burst of calls for one page id: a re-translation hours later is a new burst.
const PAGE_GAP_MS = 10 * 60_000;
const page = entries.filter((e) => e.pageId && e.purpose !== "memory-update" && !e.purpose.startsWith("memory-") && e.purpose !== "series-profile");
const bursts: Array<{ pageId: string; at: string; calls: Entry[] }> = [];
const open = new Map<string, { pageId: string; at: string; calls: Entry[]; last: number }>();
for (const e of page) {
  const t = Date.parse(e.at);
  const cur = open.get(e.pageId!);
  if (cur && t - cur.last < PAGE_GAP_MS && !(e.purpose === "translate-page" && cur.calls.some((c) => c.purpose === "translate-page" && c.ok))) {
    cur.calls.push(e);
    cur.last = t;
  } else {
    const b = { pageId: e.pageId!, at: e.at, calls: [e], last: t };
    open.set(e.pageId!, b);
    bursts.push(b);
  }
}
const n = bursts.length;
const per = bursts.map((b) => b.calls.length);
const pageCost = bursts.map((b) => b.calls.reduce((s, e) => s + (e.costUsd || 0), 0));
console.log(`\nPer translated page (${n} pages): calls p50 ${q(per, 0.5)}, p95 ${q(per, 0.95)}, max ${Math.max(0, ...per)}; cost p50 ${usd(q(pageCost, 0.5))}, p95 ${usd(q(pageCost, 0.95))}`);
for (const p of ["translate-page", "repair", "recall", "address-revise"]) {
  const k = bursts.filter((b) => b.calls.some((c) => c.purpose === p)).length;
  console.log(`  pages with a ${p.padEnd(15)} call: ${String(k).padStart(5)} (${pct(k, n)})`);
}
const failedFirst = bursts.filter((b) => b.calls.filter((c) => c.purpose === "translate-page").length > 1).length;
console.log(`  pages translated more than once in one burst (failed or retried): ${failedFirst}`);
const worst = bursts.map((b, i) => ({ b, cost: pageCost[i] })).sort((a, b) => b.b.calls.length - a.b.calls.length || b.cost - a.cost).slice(0, 5);
console.log("  most calls:");
for (const { b, cost } of worst) console.log(`    ${b.at.slice(0, 19)} ${b.pageId}: ${b.calls.map((c) => c.purpose + (c.ok ? "" : "(failed)")).join(", ")}  ${usd(cost)}`);

// Same page translated again later (opening a cached page should not call the model).
const again = new Map<string, number>();
for (const b of bursts) again.set(b.pageId, (again.get(b.pageId) ?? 0) + 1);
const repeated = [...again.values()].filter((v) => v > 1).length;
console.log(`  page ids translated in more than one burst (re-translations, compare runs, models): ${repeated} of ${again.size}`);

// ---------------------------------------------------------------- background memory
const bg = entries.filter((e) => e.purpose.startsWith("memory-") || e.purpose === "series-profile");
const bgCost = bg.reduce((s, e) => s + (e.costUsd || 0), 0);
console.log(`\nBackground memory: ${bg.length} calls, ${usd(bgCost)} (${pct(bgCost, total)}), ${(bg.length / Math.max(1, n)).toFixed(2)} calls per translated page`);
