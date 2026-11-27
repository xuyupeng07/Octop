import type { TokenUsage } from "../../../api/types";

export interface SessionUsageSummary {
  /** Tokens billed as input across the whole conversation. */
  inputTokens: number;
  /** Tokens produced across the whole conversation. */
  outputTokens: number;
  /** Share of the input served from the prompt cache; null when unknown. */
  cacheHitPercent: number | null;
}

/**
 * Totals for the context popover: what this conversation has billed so far.
 * `input_tokens` already includes cached reads, so the hit rate is
 * `cache_read_tokens / input_tokens`.
 */
export function summarizeSessionUsage(
  usage: TokenUsage | null | undefined,
): SessionUsageSummary | null {
  if (!usage) return null;
  const inputTokens = usage.input_tokens ?? 0;
  const outputTokens = usage.output_tokens ?? 0;
  if (inputTokens <= 0 && outputTokens <= 0) return null;
  const cacheReadTokens = usage.cache_read_tokens;
  const cacheHitPercent =
    typeof cacheReadTokens === "number" && inputTokens > 0
      ? Math.round((cacheReadTokens / inputTokens) * 100)
      : null;
  return { inputTokens, outputTokens, cacheHitPercent };
}
