import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MessageBubble from "./MessageBubble";
import type { ChatMessage } from "../hooks/useChat";
import { readMessageFeedback } from "../utils/messageFeedback";

vi.mock("../../../hooks/useServerTimezone", () => ({
  useServerTimezone: () => "UTC",
}));

vi.mock("../../../hooks/useCurrentUser", () => ({
  useCurrentUser: () => ({ username: "ada", display_name: "Ada" }),
}));

vi.mock("../../../context/VoiceOutputContext", () => ({
  useVoiceOutputContext: () => ({ speakingId: null, speak: vi.fn() }),
}));

vi.mock("../../../context/AgentContext", () => ({
  useAgent: () => ({
    activeAgent: { agent_id: "helper", name: "助手", icon_name: "bot" },
    agents: [],
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

function assistant(extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: extra.id ?? "assistant-1",
    role: "assistant",
    content: extra.content ?? "hello there",
    status: "done",
    timestamp: 1_700_000_000_000,
    ...extra,
  };
}

describe("MessageBubble assistant feedback", () => {
  it("toggles like off when clicked again", () => {
    render(
      <MessageBubble
        message={assistant({ id: "bubble-like" })}
        agentId="helper"
      />,
    );

    const like = screen.getByRole("button", { name: "有帮助" });
    expect(like).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(like);
    expect(like).toHaveAttribute("aria-pressed", "true");
    expect(readMessageFeedback("bubble-like")).toBe("up");

    fireEvent.click(like);
    expect(like).toHaveAttribute("aria-pressed", "false");
    expect(readMessageFeedback("bubble-like")).toBeNull();
  });

  it("swaps like for dislike and keeps only one active", () => {
    render(
      <MessageBubble
        message={assistant({ id: "bubble-swap" })}
        agentId="helper"
      />,
    );

    const like = screen.getByRole("button", { name: "有帮助" });
    const dislike = screen.getByRole("button", { name: "没帮助" });

    fireEvent.click(like);
    fireEvent.click(dislike);

    expect(like).toHaveAttribute("aria-pressed", "false");
    expect(dislike).toHaveAttribute("aria-pressed", "true");
    expect(readMessageFeedback("bubble-swap")).toBe("down");
  });

  it("restores the vote after the bubble remounts", () => {
    const first = render(
      <MessageBubble
        message={assistant({ id: "bubble-remount" })}
        agentId="helper"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "有帮助" }));
    first.unmount();

    render(
      <MessageBubble
        message={assistant({ id: "bubble-remount" })}
        agentId="helper"
      />,
    );
    expect(screen.getByRole("button", { name: "有帮助" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
