import { addTotal, appendText, getText, getTotal } from "./store";
import { env } from "./env";

export interface LedgerEntry {
  at: string;
  model: string;
  purpose: string;
  pageId?: string;
  ok: boolean;
  costUsd: number;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  /** Tokens written to the provider cache (billed 1.25x on Claude). */
  cacheWriteTokens?: number;
  /** Prompt size estimated before sending (estimateRequestTokens). */
  estTokens?: number;
  /** The provider counted more than LONG_CONTEXT_TOKENS: a pricier tier on some models. */
  overLongContext?: boolean;
  ms?: number;
  ttfbMs?: number;
  provider?: string;
  /** Request body size; images dominate it. */
  reqKb?: number;
  retries?: number;
  error?: string;
}

/** .private/ledger.jsonl, or the same lines in Redis with a shared running total (store.ts). */
const KEY = "ledger.jsonl";
const TOTAL = "ledger-spent-usd";
let spentCache: number | undefined;

export async function spentUsd(): Promise<number> {
  // Several instances of a deployment spend from one budget: read the shared total every time.
  const shared = await getTotal(TOTAL);
  if (shared !== undefined) return shared;
  if (spentCache !== undefined) return spentCache;
  spentCache = ((await getText(KEY)) ?? "")
    .split("\n")
    .filter(Boolean)
    .reduce((sum, line) => sum + (Number((JSON.parse(line) as LedgerEntry).costUsd) || 0), 0);
  return spentCache;
}

export class BudgetError extends Error {
  code = "budget";
}

/** Refuse a paid call that could cross the user-approved budget. */
export async function assertBudget(estimateUsd = 0.05): Promise<void> {
  const spent = await spentUsd();
  if (spent + estimateUsd > env.budgetUsd) {
    throw new BudgetError(`Budget reached: $${spent.toFixed(4)} spent of $${env.budgetUsd.toFixed(2)} allowed. Ask the user before raising it.`);
  }
}

export async function record(entry: LedgerEntry): Promise<void> {
  await appendText(KEY, JSON.stringify(entry) + "\n");
  if ((await addTotal(TOTAL, entry.costUsd || 0)) === undefined) spentCache = (await spentUsd()) + (entry.costUsd || 0);
}
