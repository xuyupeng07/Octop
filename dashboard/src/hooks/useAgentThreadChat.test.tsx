import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatAttachment } from "../pages/Chat/hooks/useChat";
import { useAgentThreadChat } from "./useAgentThreadChat";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  listCompanyContext: vi.fn(),
  create: vi.fn(),
  patch: vi.fn(),
  rebind: vi.fn(),
  sendMessage: vi.fn(),
  cancelStream: vi.fn(),
  loadHistory: vi.fn(),
  loadMoreHistory: vi.fn(),
  resumeHitl: vi.fn(),
}));

vi.mock("../api/modules/octopThreads", () => ({
  octopThreadsApi: {
    list: mocks.list,
    listCompanyContext: mocks.listCompanyContext,
    create: mocks.create,
    patch: mocks.patch,
    rebind: mocks.rebind,
  },
}));

vi.mock("../pages/Chat/hooks/useChat", () => ({
  useChat: () => ({
    messages: [],
    isStreaming: false,
    sendMessage: mocks.sendMessage,
    cancelStream: mocks.cancelStream,
    loadHistory: mocks.loadHistory,
    loadMoreHistory: mocks.loadMoreHistory,
    historyHasMore: false,
    resumeHitl: mocks.resumeHitl,
  }),
}));

vi.mock("../pages/Chat/hooks/useSessions", () => ({
  pickPreferredSession: () => null,
  toSession: (row: unknown) => row,
}));

const attachment: ChatAttachment = {
  url: "https://example.test/report.csv",
  filename: "report.csv",
  mediaType: "text/csv",
  workspacePath: "inbound/report.csv",
  kind: "file",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue([]);
  mocks.listCompanyContext.mockResolvedValue([]);
  mocks.create.mockResolvedValue({
    thread_id: "thread-1",
    session_key: "agent-1:thread-1",
  });
  mocks.patch.mockResolvedValue({});
});

describe("useAgentThreadChat attachment send", () => {
  it("forwards uploaded attachments to the chat store", async () => {
    const { result } = renderHook(() =>
      useAgentThreadChat("agent-1", {
        pinKey: "octop:test-attachments-thread",
      }),
    );

    await waitFor(() => expect(result.current.threadId).toBe("thread-1"));

    act(() => result.current.send("请整理这份资料", [attachment]));

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      "请整理这份资料",
      "agent-1:thread-1",
      "agent-1",
      [attachment],
      "thread-1",
    );
  });

  it("allows an attachment-only message", async () => {
    const { result } = renderHook(() =>
      useAgentThreadChat("agent-1", {
        pinKey: "octop:test-attachment-only-thread",
      }),
    );

    await waitFor(() => expect(result.current.threadId).toBe("thread-1"));

    act(() => result.current.send("", [attachment]));

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      "",
      "agent-1:thread-1",
      "agent-1",
      [attachment],
      "thread-1",
    );
  });

  it("isolates the AI writer on the company-context thread channel", async () => {
    mocks.create.mockResolvedValue({
      thread_id: "thread-cc",
      session_key: "agent-1:company_context:1:dm",
    });
    const { result } = renderHook(() =>
      useAgentThreadChat("agent-1", {
        pinKey: "octop:test-company-context-thread",
        surface: "company_context",
      }),
    );

    await waitFor(() => expect(result.current.threadId).toBe("thread-cc"));

    expect(mocks.listCompanyContext).toHaveBeenCalledWith("agent-1");
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith("agent-1", {
      rebind: false,
      surface: "company_context",
    });

    act(() => result.current.send("你好"));

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      "你好",
      "agent-1:company_context:1:dm",
      "agent-1",
      undefined,
      "thread-cc",
    );
  });

  it("ignores an empty message without attachments", async () => {
    const { result } = renderHook(() =>
      useAgentThreadChat("agent-1", {
        pinKey: "octop:test-empty-thread",
      }),
    );

    await waitFor(() => expect(result.current.threadId).toBe("thread-1"));

    act(() => result.current.send("   "));

    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });
});
