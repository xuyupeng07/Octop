import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentChatApi } from "../../../api/modules/agentChat";
import type { OctopAgent } from "../../../context/AgentContext";
import { useExpertChatWelcome } from "./useExpertQuickCards";

vi.mock("../../../api/modules/agentChat", () => ({
  agentChatApi: { welcome: vi.fn() },
}));

function agent(id: string): OctopAgent {
  return { agent_id: id, name: id } as unknown as OctopAgent;
}

const expertA = agent("expert-a");
const expertB = agent("expert-b");

describe("useExpertChatWelcome", () => {
  afterEach(() => {
    vi.mocked(agentChatApi.welcome).mockReset();
  });

  it("clears the previous expert's copy before the new lookup resolves", async () => {
    vi.mocked(agentChatApi.welcome).mockResolvedValueOnce({
      quick_prompts: [
        {
          title: "A task",
          description: "A desc",
          prompt: "A prompt",
        },
      ],
      welcome_message: "A suffix",
      greeting: "Hi A",
    });

    const { result, rerender } = renderHook(
      ({ current }: { current: OctopAgent }) => useExpertChatWelcome(current),
      { initialProps: { current: expertA } },
    );

    await waitFor(() => {
      expect(result.current.quickCards).toHaveLength(1);
      expect(result.current.greeting).toBe("Hi A");
    });

    // Switching experts keeps the request pending: the previous expert's name,
    // description and prompts must not stay on screen under the new avatar.
    vi.mocked(agentChatApi.welcome).mockReturnValue(
      new Promise(() => undefined),
    );
    act(() => {
      rerender({ current: expertB });
    });

    expect(result.current.quickCards).toEqual([]);
    expect(result.current.welcomeSuffix).toBeNull();
    expect(result.current.greeting).toBeNull();
    expect(result.current.loading).toBe(true);
  });
});
