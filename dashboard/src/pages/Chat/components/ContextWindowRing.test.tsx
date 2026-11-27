import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../api/modules/octopThreads", () => ({
  octopThreadsApi: {
    contextUsage: vi.fn().mockResolvedValue({
      max_tokens: 128_000,
      used_tokens: 41_000,
      segments: [],
      decision_saved: 0,
    }),
  },
}));

import ContextWindowRing from "./ContextWindowRing";

async function openPopover() {
  await act(async () => {
    fireEvent.click(screen.getByRole("progressbar"));
  });
}

describe("ContextWindowRing — session totals", () => {
  it("shows billed input, cache hit rate, and output", async () => {
    render(
      <ContextWindowRing
        usedTokens={41_000}
        maxTokens={128_000}
        agentId="agent-1"
        threadId="thread-1"
        sessionUsage={{
          input_tokens: 161_726,
          cache_read_tokens: 122_112,
          output_tokens: 4_203,
        }}
      />,
    );

    await openPopover();

    expect(await screen.findByText("chatUsage.sessionTotal")).toBeTruthy();
    expect(screen.getByText("161.7k")).toBeTruthy();
    expect(screen.getByText("76%")).toBeTruthy();
    expect(screen.getByText("4.2k")).toBeTruthy();
  });

  it("hides the totals until a turn reports usage", async () => {
    render(
      <ContextWindowRing
        usedTokens={41_000}
        maxTokens={128_000}
        agentId="agent-1"
        threadId="thread-1"
        sessionUsage={null}
      />,
    );

    await openPopover();

    expect(
      await screen.findByText("chat.contextWindow.breakdownTitle"),
    ).toBeTruthy();
    expect(screen.queryByText("chatUsage.sessionTotal")).toBeNull();
  });
});
