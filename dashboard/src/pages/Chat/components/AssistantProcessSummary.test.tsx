import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantTurnSplit } from "../utils/messageContent";
import type { ChatMessage } from "../hooks/useChat";
import {
  COLLAPSE_THINKING_SOLO_KEY,
  COLLAPSE_THINKING_TEAM_KEY,
} from "../hooks/useCollapseThinking";
import AssistantProcessSummary from "./AssistantProcessSummary";
import ChatTitleBar from "./ChatTitleBar";

vi.mock("../../../components/Markdown/LazyMarkdown", () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock("./MessageBubble", () => ({ ToolDetailsInline: () => null }));
vi.mock("./SessionChannelIcon", () => ({ default: () => null }));

function thinkingSplit(content = "Thinking content"): AssistantTurnSplit {
  const item = { messageId: "thinking", content, isStreaming: true };
  return {
    tools: [],
    thinkings: [item],
    processSteps: [{ kind: "thinking", item }],
    answerMessage: null,
  };
}

/** Same turn with the reply's first visible text landed. */
function withAnswer(
  split: AssistantTurnSplit,
  content: string,
): AssistantTurnSplit {
  return {
    ...split,
    answerMessage: {
      id: "answer",
      role: "assistant",
      content,
      status: "streaming",
      timestamp: Date.now(),
    },
  };
}

function runningToolSplit(name = "read_file"): AssistantTurnSplit {
  const message: ChatMessage = {
    id: "tool-1",
    role: "assistant",
    content: "",
    status: "streaming",
    timestamp: Date.now(),
    toolData: { name, arguments: "{}" },
  };
  return {
    tools: [message],
    thinkings: [],
    processSteps: [{ kind: "tool", message }],
    answerMessage: null,
  };
}

function TitleBar({ isTeam = false }: { isTeam?: boolean }) {
  return (
    <ChatTitleBar
      session={{
        id: "thread",
        threadId: "thread",
        name: "Chat",
        updatedAt: null,
        channelType: "dashboard",
      }}
      title="Chat"
      onRename={vi.fn()}
      onPin={vi.fn()}
      onFork={vi.fn()}
      onDelete={vi.fn()}
      isTeam={isTeam}
    />
  );
}

describe("thinking display preference", () => {
  beforeEach(() => window.localStorage.clear());

  it("expands the process fold by default while streaming", () => {
    render(<AssistantProcessSummary split={thinkingSplit()} isStreaming />);
    expect(screen.getByTestId("process-summary-toggle")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Thinking content")).toBeInTheDocument();
  });

  it("folds the process as soon as the reply's first character lands", async () => {
    const split = thinkingSplit();
    const { rerender } = render(
      <AssistantProcessSummary split={split} isStreaming />,
    );
    const toggle = screen.getByTestId("process-summary-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    // Still streaming: the first visible answer character is enough to fold.
    rerender(
      <AssistantProcessSummary split={withAnswer(split, "共")} isStreaming />,
    );
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => {
      expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    });
  });

  it("keeps a fold the user reopens mid-stream open", () => {
    const split = withAnswer(thinkingSplit(), "共");
    const { rerender } = render(
      <AssistantProcessSummary split={split} isStreaming />,
    );
    const toggle = screen.getByTestId("process-summary-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    rerender(
      <AssistantProcessSummary
        split={withAnswer(split, "共有 47 条")}
        isStreaming
      />,
    );
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("collapses by default while streaming in team chats", () => {
    render(
      <AssistantProcessSummary split={thinkingSplit()} isStreaming isTeam />,
    );
    expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    expect(screen.getByRole("button")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("auto-collapses a thinking burst once it stops streaming", async () => {
    window.localStorage.setItem(COLLAPSE_THINKING_SOLO_KEY, "false");
    const liveItem = {
      messageId: "thinking",
      content: "Thinking content",
      isStreaming: true,
    };
    const live: AssistantTurnSplit = {
      tools: [],
      thinkings: [liveItem],
      processSteps: [{ kind: "thinking", item: liveItem }],
      answerMessage: null,
    };
    const { rerender } = render(
      <AssistantProcessSummary split={live} isStreaming />,
    );
    expect(screen.getByText("Thinking content")).toBeInTheDocument();

    // Thinking finished, but the turn keeps streaming (answer / next tool).
    const settledItem = { ...liveItem, isStreaming: false };
    const settled: AssistantTurnSplit = {
      tools: [],
      thinkings: [settledItem],
      processSteps: [{ kind: "thinking", item: settledItem }],
      answerMessage: null,
    };
    rerender(<AssistantProcessSummary split={settled} isStreaming />);
    await waitFor(() => {
      expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    });

    // The folded row stays readable and can be reopened.
    fireEvent.click(screen.getByRole("button", { name: "思考" }));
    expect(screen.getByText("Thinking content")).toBeInTheDocument();
  });

  it("shows a live hint while a tool is running", () => {
    render(<AssistantProcessSummary split={runningToolSplit()} isStreaming />);
    expect(screen.getByText(/正在调用工具|Calling tools/)).toBeInTheDocument();
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });

  it("shows an organizing hint between tool rounds", () => {
    const message: ChatMessage = {
      id: "tool-done",
      role: "assistant",
      content: "",
      status: "done",
      timestamp: Date.now(),
      toolData: { name: "read_file", arguments: "{}", output: "ok" },
    };
    const split: AssistantTurnSplit = {
      tools: [message],
      thinkings: [],
      processSteps: [{ kind: "tool", message }],
      answerMessage: null,
    };
    render(<AssistantProcessSummary split={split} isStreaming />);
    const label = screen.getByText(/整理结果中|Organizing results/);
    expect(label.nextElementSibling).toHaveAttribute("aria-hidden", "true");
  });

  it("drops the organizing hint once the answer text is visible", () => {
    const message: ChatMessage = {
      id: "tool-done",
      role: "assistant",
      content: "",
      status: "done",
      timestamp: Date.now(),
      toolData: { name: "read_file", arguments: "{}", output: "ok" },
    };
    const split: AssistantTurnSplit = {
      tools: [message],
      thinkings: [],
      processSteps: [{ kind: "tool", message }],
      answerMessage: {
        id: "answer",
        role: "assistant",
        content: "共有 47 条。",
        status: "done",
        timestamp: Date.now(),
      },
    };
    render(<AssistantProcessSummary split={split} isStreaming />);
    expect(
      screen.queryByText(/整理结果中|Organizing results/),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/执行中|Working/)).toBeInTheDocument();
  });

  it("follows the newest process row inside the capped fold while streaming", () => {
    window.localStorage.setItem(COLLAPSE_THINKING_SOLO_KEY, "false");
    const { rerender } = render(
      <AssistantProcessSummary split={thinkingSplit()} isStreaming />,
    );
    const body = screen.getByTestId("process-summary-body");
    // jsdom does no layout; pretend the fold overflows its capped box.
    Object.defineProperty(body, "clientHeight", {
      configurable: true,
      value: 200,
    });
    Object.defineProperty(body, "scrollHeight", {
      configurable: true,
      value: 600,
    });

    rerender(
      <AssistantProcessSummary
        split={thinkingSplit("More thinking")}
        isStreaming
      />,
    );
    expect(body.scrollTop).toBe(600);

    // A user reading an earlier row must keep their place as events arrive.
    body.scrollTop = 100;
    fireEvent.scroll(body);
    rerender(
      <AssistantProcessSummary
        split={thinkingSplit("Even more")}
        isStreaming
      />,
    );
    expect(body.scrollTop).toBe(100);
  });

  it("does not jump a reopened fold to the bottom once the turn settles", () => {
    window.localStorage.setItem(COLLAPSE_THINKING_SOLO_KEY, "false");
    const { rerender } = render(
      <AssistantProcessSummary split={thinkingSplit()} isStreaming />,
    );
    rerender(<AssistantProcessSummary split={thinkingSplit()} />);
    // Finished turns fold themselves; reopening is a deliberate read of history.
    fireEvent.click(screen.getByRole("button"));
    const body = screen.getByTestId("process-summary-body");
    Object.defineProperty(body, "clientHeight", {
      configurable: true,
      value: 200,
    });
    Object.defineProperty(body, "scrollHeight", {
      configurable: true,
      value: 600,
    });

    rerender(<AssistantProcessSummary split={thinkingSplit("More")} />);
    expect(body.scrollTop).toBe(0);
  });

  it("shows done and the turn duration instead of a call tally", () => {
    const message: ChatMessage = {
      id: "tool-done",
      role: "assistant",
      content: "",
      status: "done",
      timestamp: Date.now(),
      toolData: { name: "read_file", arguments: "{}", output: "ok" },
    };
    const split: AssistantTurnSplit = {
      tools: [message],
      thinkings: [],
      processSteps: [{ kind: "tool", message }],
      answerMessage: {
        id: "answer",
        role: "assistant",
        content: "共有 47 条。",
        status: "done",
        timestamp: Date.now(),
        durationMs: 653_000,
      },
    };
    render(<AssistantProcessSummary split={split} />);
    expect(
      screen.getByText(/已完成，用时 10 分 53 秒|Done in 10m 53s/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/已调用|Called \d/)).not.toBeInTheDocument();
  });

  it("saves the menu choice and applies it to mounted panels and later visits", async () => {
    const { unmount } = render(
      <>
        <TitleBar />
        <AssistantProcessSummary split={thinkingSplit()} isStreaming />
      </>,
    );
    expect(screen.getByText("Thinking content")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    const preference = await screen.findByRole("switch", {
      name: "chat.collapseThinking",
    });
    expect(preference).not.toBeChecked();
    fireEvent.click(
      screen.getByRole("menuitem", { name: /chat.collapseThinking/ }),
    );
    expect(window.localStorage.getItem(COLLAPSE_THINKING_SOLO_KEY)).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    });
    unmount();
    render(
      <>
        <TitleBar />
        <AssistantProcessSummary split={thinkingSplit()} isStreaming />
      </>,
    );
    expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    expect(
      await screen.findByRole("switch", { name: "chat.collapseThinking" }),
    ).toBeChecked();
  });

  it("defaults team menu switch on and stores team preference separately", async () => {
    render(
      <>
        <TitleBar isTeam />
        <AssistantProcessSummary split={thinkingSplit()} isStreaming isTeam />
      </>,
    );
    expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    const preference = await screen.findByRole("switch", {
      name: "chat.collapseThinking",
    });
    expect(preference).toBeChecked();
    fireEvent.click(preference);
    expect(window.localStorage.getItem(COLLAPSE_THINKING_TEAM_KEY)).toBe(
      "false",
    );
    expect(window.localStorage.getItem(COLLAPSE_THINKING_SOLO_KEY)).toBeNull();
    expect(screen.getByText("Thinking content")).toBeInTheDocument();
  });

  it("allows manual expansion during streaming without resetting on content updates", () => {
    window.localStorage.setItem(COLLAPSE_THINKING_SOLO_KEY, "true");
    const { rerender } = render(
      <AssistantProcessSummary split={thinkingSplit()} isStreaming />,
    );
    expect(screen.queryByText("Thinking content")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button"));
    rerender(
      <AssistantProcessSummary
        split={thinkingSplit("More thinking")}
        isStreaming
      />,
    );
    expect(screen.getByText("More thinking")).toBeInTheDocument();
    rerender(
      <AssistantProcessSummary split={thinkingSplit()} isStreaming={false} />,
    );
    rerender(<AssistantProcessSummary split={thinkingSplit()} isStreaming />);
    expect(screen.getByRole("button")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("holds a lone decision row until the reply settles", () => {
    const split: AssistantTurnSplit = {
      tools: [],
      thinkings: [],
      processSteps: [
        {
          kind: "decision",
          notice: {
            model: "laya",
            empty: true,
            parts: [],
          },
        },
      ],
      answerMessage: null,
    };
    const { rerender } = render(
      <AssistantProcessSummary split={split} isStreaming />,
    );
    expect(
      screen.queryByText(/决策模型|Decision model/),
    ).not.toBeInTheDocument();
    rerender(<AssistantProcessSummary split={split} isStreaming={false} />);
    expect(screen.getByText(/决策模型|Decision model/)).toBeInTheDocument();
  });

  it("keeps a streaming decision inside the tool summary", () => {
    window.localStorage.setItem(COLLAPSE_THINKING_SOLO_KEY, "false");
    const tool = runningToolSplit();
    const split: AssistantTurnSplit = {
      ...tool,
      processSteps: [
        {
          kind: "decision",
          notice: {
            model: "laya",
            empty: true,
            parts: [],
          },
        },
        ...tool.processSteps,
      ],
    };
    render(<AssistantProcessSummary split={split} isStreaming />);
    expect(screen.getByText(/正在调用工具|Calling tools/)).toBeInTheDocument();
    expect(screen.getByText(/决策模型|Decision model/)).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("keeps a decision row collapsed like other tools", () => {
    const split: AssistantTurnSplit = {
      tools: [],
      thinkings: [],
      processSteps: [
        {
          kind: "decision",
          notice: {
            model: "laya",
            empty: false,
            parts: [
              { kind: "result", kept: [{ name: "可以收工", score: 0.9 }] },
            ],
          },
        },
      ],
      answerMessage: null,
    };
    render(<AssistantProcessSummary split={split} />);
    expect(screen.getByRole("button")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByText(/可以收工/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/可以收工/)).toBeInTheDocument();
  });

  it("can restore automatic expansion from the menu", async () => {
    window.localStorage.setItem(COLLAPSE_THINKING_SOLO_KEY, "true");
    render(
      <>
        <TitleBar />
        <AssistantProcessSummary split={thinkingSplit()} isStreaming />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    const preference = await screen.findByRole("switch", {
      name: "chat.collapseThinking",
    });
    expect(preference).toBeChecked();
    fireEvent.click(preference);
    expect(window.localStorage.getItem(COLLAPSE_THINKING_SOLO_KEY)).toBe(
      "false",
    );
    expect(screen.getByText("Thinking content")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    expect(
      await screen.findByRole("switch", { name: "chat.collapseThinking" }),
    ).not.toBeChecked();
  });
});
