import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "../hooks/useChat";
import AssistantTurnView from "./AssistantTurnView";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const templates: Record<string, string> = {
        "chat.turnOutputs": "本轮产物（{{count}}）",
        "chat.viewAllOutputs": "查看全部",
        "chat.downloadOutput": "下载 {{name}}",
        "chat.fileChangePending": "进行中",
        "chat.fileChangeMore": "还有 {{count}} 个",
        "chat.editFileCard": "编辑了{{count}}个文件",
      };
      let text = templates[key];
      if (text === undefined) return key;
      for (const [name, value] of Object.entries(opts ?? {})) {
        text = text.replaceAll(`{{${name}}}`, String(value));
      }
      return text;
    },
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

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
    activeAgentId: "host",
    activeAgent: { agent_id: "host", name: "助手", icon_name: "bot" },
    agents: [{ agent_id: "host", name: "助手", icon_name: "bot" }],
  }),
}));

function writeMessage(status: ChatMessage["status"]): ChatMessage {
  return {
    id: "tool",
    role: "assistant",
    content: "",
    timestamp: 1,
    status,
    toolData: {
      name: "write_file",
      arguments: JSON.stringify({
        file_path: "outbound/左宾数字分身-自我介绍.md",
        content: "# 你好\n",
      }),
      output: "Wrote outbound/左宾数字分身-自我介绍.md",
    },
  };
}

function answerMessage(status: ChatMessage["status"]): ChatMessage {
  return {
    id: "answer",
    role: "assistant",
    content: "已经写好了。",
    timestamp: 1,
    status,
  };
}

describe("AssistantTurnView turn outputs", () => {
  it("holds the output list until the reply stops streaming", () => {
    const onEditFile = vi.fn();
    const { rerender } = render(
      <AssistantTurnView
        isTurnInProgress
        afterLatestUser
        onEditFile={onEditFile}
        messages={[writeMessage("done"), answerMessage("streaming")]}
      />,
    );
    expect(screen.queryByText(/本轮产物/)).toBeNull();
    expect(screen.queryByText(/编辑了/)).toBeNull();

    rerender(
      <AssistantTurnView
        afterLatestUser
        onEditFile={onEditFile}
        messages={[writeMessage("done"), answerMessage("done")]}
      />,
    );
    expect(screen.getByText("本轮产物（1）")).toBeInTheDocument();
  });
});
