/*
 * Claude prices, in US dollars per million tokens (platform.claude.com pricing page,
 * checked 26 Dec 2026). Used to log what every AI request cost and to stop before
 * the budget is spent. Unknown models are priced as the dearest one listed, so a
 * new model never slips past the budget as "free".
 */

type Price = { input: number; output: number; cacheWrite: number; cacheRead: number };

export const PRICES: Record<string, Price> = {
  // Prompts up to 100,000 tokens; ours are far shorter.
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
};

const FALLBACK = PRICES["claude-opus-5-5"];

export function priceOf(model: string | null | undefined): Price {
  return (model && PRICES[model]) || FALLBACK;
}

export type TokenCounts = { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number };

/** What one request cost, in US dollars. `inputTokens` excludes cache reads and writes, as the API reports it. */
export function aiCostUsd(model: string | null | undefined, u: TokenCounts): number {
  const p = priceOf(model);
  const cost = u.inputTokens * p.input + u.outputTokens * p.output + (u.cacheReadTokens ?? 0) * p.cacheRead + (u.cacheWriteTokens ?? 0) * p.cacheWrite;
  return Math.round((cost / 1_000_000) * 1e6) / 1e6;
}

/** The most a request can cost: its prompt (estimated) plus every output token it's allowed. */
export function maxCallCostUsd(model: string, maxTokens: number, promptTokens = 4000): number {
  return aiCostUsd(model, { inputTokens: promptTokens, outputTokens: maxTokens });
}

/** "$0.0123" for small amounts, "$1.23" otherwise. */
export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  if (n < 1) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(2)}`;
}
