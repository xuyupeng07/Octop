import { forwardRef, useImperativeHandle, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The history row import graph reaches pdfjs, which reads DOMMatrix at load time.
vi.hoisted(() => {
  if (typeof globalThis.DOMMatrix === "undefined") {
    globalThis.DOMMatrix = class DOMMatrix {} as unknown as typeof DOMMatrix;
  }
});

const mocks = vi.hoisted(() => ({
  onContextChanged: vi.fn(),
  setPrefillText: vi.fn(),
  state: { isStreaming: false, messages: [] as unknown[] },
}));

vi.mock("../../../context/AgentContext", () => ({
  useAgent: () => ({
    agents: [{ agent_id: "agent-1", name: "测试专家" }],
    activeAgentId: "agent-1",
    loading: false,
  }),
}));

vi.mock("../../../hooks/useIsMobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("../../../components/AgentSelector", () => ({
  default: () => <div data-testid="agent-selector" />,
}));

vi.mock("../../../hooks/useAgentThreadChat", () => ({
  useAgentThreadChat: () => ({
    threadId: "thread-1",
    threads: [],
    booting: false,
    bootError: null,
    messages: mocks.state.messages,
    isStreaming: mocks.state.isStreaming,
    send: vi.fn(),
    cancelStream: vi.fn(),
    startNewThread: vi.fn(),
    selectThread: vi.fn(),
    refreshThreads: vi.fn(),
    reload: vi.fn(),
  }),
}));

vi.mock("../../Chat/components/MessageList", () => ({
  default: () => <div data-testid="message-list" />,
}));

vi.mock("../../Chat/components/ChatInput", () => ({
  default: forwardRef<
    { setPrefillText: (text: string) => void },
    { placeholder?: string }
  >(function FakeChatInput(props, ref) {
    useImperativeHandle(ref, () => ({
      setPrefillText: mocks.setPrefillText,
    }));
    return <textarea readOnly placeholder={props.placeholder} />;
  }),
}));

import CompanyContextAiPanel from "./CompanyContextAiPanel";

function renderPanel(fileTree?: ReactNode) {
  return render(
    <MemoryRouter>
      <CompanyContextAiPanel
        onCollapse={vi.fn()}
        onContextChanged={mocks.onContextChanged}
        fileTree={fileTree}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.removeItem("octop:company-context:tree-open");
  mocks.state.isStreaming = false;
  mocks.state.messages = [];
});

describe("CompanyContextAiPanel", () => {
  it("toggles the file tree from the header", async () => {
    renderPanel(<div data-testid="file-tree">文件树</div>);
    expect(screen.getByTestId("file-tree")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "收起文件树" }));
    expect(screen.queryByTestId("file-tree")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "显示文件树" }));
    expect(screen.getByTestId("file-tree")).toBeInTheDocument();
  });
  it("renders the writer intro with the scoped composer placeholder", () => {
    renderPanel();

    expect(screen.getByText("让 AI 帮你写企业上下文")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        "描述你的企业，或上传资料让 AI 整理进企业上下文…",
      ),
    ).toBeInTheDocument();
  });

  it("prefills the shared chat input from a quick prompt", async () => {
    renderPanel();

    fireEvent.click(
      await screen.findByRole("button", { name: "完善企业画像" }),
    );

    expect(mocks.setPrefillText).toHaveBeenCalledWith(
      expect.stringContaining("企业画像"),
    );
  });

  it("refreshes the page once an AI turn finishes", () => {
    const { rerender } = renderPanel();
    expect(mocks.onContextChanged).not.toHaveBeenCalled();

    mocks.state.isStreaming = true;
    rerender(
      <MemoryRouter>
        <CompanyContextAiPanel
          onCollapse={vi.fn()}
          onContextChanged={mocks.onContextChanged}
        />
      </MemoryRouter>,
    );
    expect(mocks.onContextChanged).not.toHaveBeenCalled();

    mocks.state.isStreaming = false;
    rerender(
      <MemoryRouter>
        <CompanyContextAiPanel
          onCollapse={vi.fn()}
          onContextChanged={mocks.onContextChanged}
        />
      </MemoryRouter>,
    );
    expect(mocks.onContextChanged).toHaveBeenCalledTimes(1);
    expect(mocks.onContextChanged).toHaveBeenCalledWith("agent-1");
  });
});
