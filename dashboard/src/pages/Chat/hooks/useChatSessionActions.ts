import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import * as chatStore from "./chatStore";
import { EMPTY_CHAT_SESSION_KEY } from "../constants";
import { pickPreferredSession, toSession, type Session } from "./useSessions";

interface UseChatSessionActionsParams {
  resolvedAgentId: string | null | undefined;
  activeThreadId: string | null;
  sessions: Session[];
  isMobile: boolean;
  setActiveAgent: (id: string) => void;
  setSidebarOpen: (open: boolean) => void;
  setSelectedModel: (model: string | null) => void;
  setHasBrowserTool: (value: boolean) => void;
  deleteSession: (id: string) => Promise<boolean | null>;
  clearMessages: () => void;
}

export function useChatSessionActions({
  resolvedAgentId,
  activeThreadId,
  sessions,
  isMobile,
  setActiveAgent,
  setSidebarOpen,
  setSelectedModel,
  setHasBrowserTool,
  deleteSession,
  clearMessages,
}: UseChatSessionActionsParams) {
  const navigate = useNavigate();

  const handleNewChat = useCallback(() => {
    setSelectedModel(null);
    setHasBrowserTool(false);
    const agent = resolvedAgentId;
    if (!agent) return;
    navigate(`/chat/${agent}`);
  }, [navigate, resolvedAgentId, setSelectedModel, setHasBrowserTool]);

  /**
   * New chat with an arbitrary expert. Unlike {@link navigateToAgent} this stays
   * on the empty-chat view instead of jumping to that expert's latest thread.
   */
  const handleNewChatWithAgent = useCallback(
    (agentId: string) => {
      if (!agentId) return;
      setSelectedModel(null);
      setHasBrowserTool(false);
      if (agentId !== resolvedAgentId) {
        setActiveAgent(agentId);
      }
      navigate(`/chat/${agentId}`);
      chatStore.clearMessages(EMPTY_CHAT_SESSION_KEY);
      if (isMobile) setSidebarOpen(false);
    },
    [
      navigate,
      resolvedAgentId,
      isMobile,
      setActiveAgent,
      setSidebarOpen,
      setSelectedModel,
      setHasBrowserTool,
    ],
  );

  const handleSelectSession = useCallback(
    (id: string) => {
      const agent = resolvedAgentId;
      if (!agent) return;
      if (id === activeThreadId) return;
      setSelectedModel(null);
      void octopThreadsApi.rebind(agent, id).catch(() => {});
      navigate(`/chat/${agent}/${id}`);
      if (isMobile) setSidebarOpen(false);
    },
    [
      activeThreadId,
      navigate,
      isMobile,
      resolvedAgentId,
      setSidebarOpen,
      setSelectedModel,
    ],
  );

  /**
   * Switch to an expert and open its latest conversation with one navigation.
   *
   * Navigating to `/chat/:agent` first and patching the path once the thread
   * lookup returned painted the blank new-task screen in between, so the page
   * visibly jumped. Resolve the latest thread first, then navigate once (the
   * new-task view when the expert has no conversation yet).
   */
  const navigateToAgent = useCallback(
    (agentId: string) => {
      if (!agentId) return;
      setActiveAgent(agentId);
      // The new-chat draft belongs to the expert we are leaving, so only that
      // session is stale here. Clearing the open thread would drop an in-flight
      // turn.
      chatStore.clearMessages(EMPTY_CHAT_SESSION_KEY);
      if (isMobile) setSidebarOpen(false);

      void (async () => {
        let target = `/chat/${agentId}`;
        try {
          const rows = await octopThreadsApi.list(agentId);
          const preferred = pickPreferredSession(rows.map(toSession));
          if (preferred) {
            void octopThreadsApi.rebind(agentId, preferred.id).catch(() => {});
            target = `/chat/${agentId}/${preferred.id}`;
          }
        } catch {
          /* fall back to the new-chat view when the lookup fails */
        }
        navigate(target, { replace: true });
      })();
    },
    [setActiveAgent, navigate, isMobile, setSidebarOpen],
  );

  const handleDeleteSession = useCallback(
    async (id: string) => {
      const deleted = await deleteSession(id);
      if (deleted !== true) return deleted;
      const agent = resolvedAgentId;
      if (id === activeThreadId && agent) {
        const remaining = sessions.filter((s) => s.id !== id);
        const preferred = pickPreferredSession(remaining);
        if (preferred) {
          navigate(`/chat/${agent}/${preferred.id}`, { replace: true });
        } else {
          navigate(`/chat/${agent}`, { replace: true });
          clearMessages();
        }
      }
      return true;
    },
    [
      activeThreadId,
      sessions,
      deleteSession,
      navigate,
      clearMessages,
      resolvedAgentId,
    ],
  );

  return {
    handleNewChat,
    handleNewChatWithAgent,
    handleSelectSession,
    navigateToAgent,
    handleDeleteSession,
  };
}
