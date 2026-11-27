import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { listSubagents } = vi.hoisted(() => ({
  listSubagents: vi.fn(),
}));
vi.mock("../../../api/modules/subagents", () => ({
  listAgentSubagents: listSubagents,
}));

import { useChatSubagents } from "./useChatSubagents";

describe("useChatSubagents", () => {
  it("drops the previous expert's subagents when the agent changes", async () => {
    let resolveA: (rows: Array<{ slug: string; name: string }>) => void = () =>
      undefined;
    listSubagents.mockImplementationOnce(
      () => new Promise((resolve) => (resolveA = resolve)),
    );
    listSubagents.mockImplementationOnce(() => new Promise(() => undefined));

    const { result, rerender } = renderHook(
      ({ agentId }: { agentId: string }) => useChatSubagents(agentId),
      { initialProps: { agentId: "a1" } },
    );

    resolveA([{ slug: "s1", name: "技能一" }]);
    await waitFor(() =>
      expect(result.current.map((row) => row.name)).toEqual(["技能一"]),
    );

    rerender({ agentId: "a2" });
    // Stale rows must not leak into the new expert's picker while loading.
    expect(result.current).toEqual([]);
  });
});
