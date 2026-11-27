import { describe, expect, it } from "vitest";
import { summarizeSessionUsage } from "./sessionUsage";

describe("summarizeSessionUsage", () => {
  it("summarises billed input/output and the prompt-cache hit rate", () => {
    expect(
      summarizeSessionUsage({
        input_tokens: 25_400,
        cache_read_tokens: 23_400,
        output_tokens: 1_400,
      }),
    ).toEqual({
      inputTokens: 25_400,
      outputTokens: 1_400,
      cacheHitPercent: 92,
    });
  });

  it("keeps a zero cache rate but hides it when the provider omits it", () => {
    expect(
      summarizeSessionUsage({ input_tokens: 1_000, output_tokens: 10 })
        ?.cacheHitPercent,
    ).toBeNull();
    expect(
      summarizeSessionUsage({
        input_tokens: 1_000,
        cache_read_tokens: 0,
        output_tokens: 10,
      })?.cacheHitPercent,
    ).toBe(0);
  });

  it("returns null when the conversation has no billed usage", () => {
    expect(summarizeSessionUsage(null)).toBeNull();
    expect(summarizeSessionUsage({})).toBeNull();
    expect(
      summarizeSessionUsage({ input_tokens: 0, output_tokens: 0 }),
    ).toBeNull();
  });
});
