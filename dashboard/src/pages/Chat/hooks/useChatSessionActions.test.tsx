import { renderHook, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useChatSessionActions } from "./useChatSessionActions";
import {
  appendUserMessage,
  getSnapshot,
  removeSession,
  type ChatMessage,
} from "./chatStore";
import { EMPTY_CHAT_SESSION_KEY } from "../constants";
import {
  octopThreadsApi,
  type OctopThread,
} from "../../../api/modules/octopThreads";

const navigateMock = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom",
  );
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock("../../../api/modules/octopThreads", async () => {
  const actual = await vi.importActual<
    typeof import("../../../api/modules/octopThreads")
  >("../../../api/modules/octopThreads");
  return {
    ...actual,
    octopThreadsApi: {
      rebind: vi.fn().mockResolvedValue({}),
      list: vi.fn().mockResolvedValue([]),
    },
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <MemoryRouter>{children}</MemoryRouter>;
}

const THREAD = "thr_leaving";

function threadRow(id: string): OctopThread {
  return {
    thread_id: id,
    title: "Latest",
    channel_type: "dashboard",
    session_key: id,
    last_active: 10,
    created_at: 1,
    is_active: true,
  };
}

function makeMessage(id: string): ChatMessage {
  return { id, role: "user", content: `message ${id}`, timestamp: Date.now() };
}

function renderActions() {
  return renderHook(
    () =>
      useChatSessionActions({
        resolvedAgentId: "agent-a",
        activeThreadId: THREAD,
        sessions: [],
        isMobile: false,
        setActiveAgent: vi.fn(),
        setSidebarOpen: vi.fn(),
        setSelectedModel: vi.fn(),
        setHasBrowserTool: vi.fn(),
        deleteSession: vi.fn().mockResolvedValue(true),
        clearMessages: vi.fn(),
      }),
    { wrapper },
  );
}

describe("handleDeleteSession", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("stays on the thread when delete is refused because a turn is active", async () => {
    const deleteSession = vi.fn().mockResolvedValue(null);
    const { result } = renderHook(
      () =>
        useChatSessionActions({
          resolvedAgentId: "agent-a",
          activeThreadId: THREAD,
          sessions: [
            {
              id: THREAD,
              name: "Live",
              threadId: THREAD,
              updatedAt: null,
              channelType: "dashboard",
            },
            {
              id: "thr_other",
              name: "Other",
              threadId: "thr_other",
              updatedAt: null,
              channelType: "dashboard",
            },
          ],
          isMobile: false,
          setActiveAgent: vi.fn(),
          setSidebarOpen: vi.fn(),
          setSelectedModel: vi.fn(),
          setHasBrowserTool: vi.fn(),
          deleteSession,
          clearMessages: vi.fn(),
        }),
      { wrapper },
    );

    let deleted: boolean | null | undefined;
    await act(async () => {
      deleted = await result.current.handleDeleteSession(THREAD);
    });

    expect(deleted).toBeNull();
    expect(navigateMock).not.toHaveBeenCalled();
  });
});

describe("navigateToAgent", () => {
  afterEach(() => {
    removeSession(THREAD);
    removeSession(EMPTY_CHAT_SESSION_KEY);
    vi.mocked(octopThreadsApi.list).mockReset().mockResolvedValue([]);
    vi.mocked(octopThreadsApi.rebind).mockReset().mockResolvedValue({});
    vi.clearAllMocks();
  });

  it("clears the new-chat view without wiping the thread being left", async () => {
    appendUserMessage(THREAD, makeMessage("m1"));
    appendUserMessage(EMPTY_CHAT_SESSION_KEY, makeMessage("draft"));

    const { result } = renderActions();
    await act(async () => {
      result.current.navigateToAgent("agent-b");
    });

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalled();
    });
    expect(getSnapshot(EMPTY_CHAT_SESSION_KEY).messages).toHaveLength(0);
    expect(getSnapshot(THREAD).messages).toHaveLength(1);
  });

  // The blank `/chat/:agent` view used to paint while the latest thread was
  // fetched, so the page jumped from the welcome screen into the conversation.
  it("opens the latest thread with a single navigation", async () => {
    vi.mocked(octopThreadsApi.list).mockResolvedValue([
      threadRow("thr_latest"),
    ]);

    const { result } = renderActions();
    act(() => {
      result.current.navigateToAgent("agent-b");
    });

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledTimes(1);
    });
    expect(navigateMock).toHaveBeenCalledWith("/chat/agent-b/thr_latest", {
      replace: true,
    });
    expect(vi.mocked(octopThreadsApi.rebind)).toHaveBeenCalledWith(
      "agent-b",
      "thr_latest",
    );
  });

  it("falls back to the new-chat view when the lookup fails", async () => {
    vi.mocked(octopThreadsApi.list).mockRejectedValue(new Error("boom"));

    const { result } = renderActions();
    act(() => {
      result.current.navigateToAgent("agent-b");
    });

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith("/chat/agent-b", {
        replace: true,
      });
    });
    expect(navigateMock).toHaveBeenCalledTimes(1);
  });
});
