import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import { octopAgentsApi } from "../../../api/modules/octopAgents";
import * as chatStore from "./chatStore";
import {
  pickPreferredSession,
  isPendingThread,
  clearPendingThread,
  type Session,
  type ThreadProbeResult,
} from "./useSessions";
import { EMPTY_CHAT_SESSION_KEY } from "../constants";

interface UseChatNavigationParams {
  routeAgentId: string | undefined;
  threadId: string | undefined;
  resolvedAgentId: string | null | undefined;
  activeThreadId: string | null;
  sessions: Session[];
  sessionsLoading: boolean;
  loadHistory: (threadId: string) => Promise<void>;
  clearMessages: () => void;
  ensureThreadInList: (threadId: string) => Promise<ThreadProbeResult>;
  fetchSessions: (activeId?: string) => Promise<Session[]>;
  refreshAgents: (opts?: { silent?: boolean }) => Promise<void>;
}

export function useChatNavigation({
  routeAgentId,
  threadId,
  resolvedAgentId,
  activeThreadId,
  sessions,
  sessionsLoading,
  loadHistory,
  clearMessages,
  ensureThreadInList,
  fetchSessions,
  refreshAgents,
}: UseChatNavigationParams) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!resolvedAgentId) return;
    if (activeThreadId) {
      if (isPendingThread(activeThreadId)) return;
      void loadHistory(activeThreadId);
    } else {
      const emptySnap = chatStore.getSnapshot(EMPTY_CHAT_SESSION_KEY);
      if (emptySnap.messages.length === 0 && !emptySnap.isStreaming) {
        clearMessages();
      }
    }
  }, [activeThreadId, resolvedAgentId, loadHistory, clearMessages]);

  const markedAgentReadRef = useRef<string | null>(null);
  useEffect(() => {
    if (!resolvedAgentId) return;
    if (markedAgentReadRef.current === resolvedAgentId) return;
    markedAgentReadRef.current = resolvedAgentId;
    void octopAgentsApi
      .markRead(resolvedAgentId)
      .then(() => refreshAgents({ silent: true }))
      .catch(() => {});
  }, [resolvedAgentId, refreshAgents]);

  useEffect(() => {
    const refreshBadges = () => void refreshAgents({ silent: true });
    refreshBadges();
    const intervalId = window.setInterval(refreshBadges, 10_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshBadges();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshAgents]);

  useEffect(() => {
    return chatStore.onStreamEvent((event) => {
      if (
        event.kind === "streamEnd" &&
        event.sessionId === (activeThreadId ?? "")
      ) {
        void fetchSessions(activeThreadId ?? undefined);
      }
    });
  }, [activeThreadId, fetchSessions]);

  // A proactive run (cron) created or wrote to a thread outside the chat socket:
  // refresh the list — and the open thread's history — without a page reload.
  useEffect(() => {
    return chatStore.onSessionEvent((event) => {
      if (event.kind !== "sessionsChanged") return;
      if (event.agentId && resolvedAgentId && event.agentId !== resolvedAgentId)
        return;
      void fetchSessions(activeThreadId ?? undefined);
      if (!activeThreadId || event.sessionId !== activeThreadId) return;
      chatStore.invalidateHistory(activeThreadId);
      void loadHistory(activeThreadId);
    });
  }, [activeThreadId, resolvedAgentId, fetchSessions, loadHistory]);

  const chatUrlStateRef = useRef<{ agentId?: string; threadId?: string }>({});

  // A thread id that moved under a different expert belongs to the previous
  // expert's conversation. Reset before paint, otherwise its messages show for
  // one frame under the new expert's URL.
  useLayoutEffect(() => {
    const prev = chatUrlStateRef.current;
    if (
      routeAgentId &&
      prev.agentId &&
      prev.agentId !== routeAgentId &&
      threadId &&
      threadId === prev.threadId
    ) {
      navigate(`/chat/${routeAgentId}`, { replace: true });
      clearMessages();
    }
    chatUrlStateRef.current = { agentId: routeAgentId, threadId };
  }, [routeAgentId, threadId, navigate, clearMessages]);

  // A chat URL without a thread id is the new-task view, so a refresh keeps the
  // blank task instead of reopening the expert's latest conversation. Only the
  // bare `/chat` entry (no expert segment yet) forwards to the resolved expert.
  useEffect(() => {
    if (!resolvedAgentId || routeAgentId || threadId) return;
    navigate(`/chat/${resolvedAgentId}`, { replace: true });
  }, [resolvedAgentId, routeAgentId, threadId, navigate]);

  const ensureThreadAttemptRef = useRef<string | null>(null);
  // A thread that is missing from the loaded session page is probed before we
  // treat it as stale. Until that probe settles, a failed history request is
  // expected (the page is about to redirect), so the UI must not report it.
  const [threadLookupSettled, setThreadLookupSettled] = useState<{
    agent: string;
    thread: string;
  } | null>(null);
  const threadLookupPending = Boolean(
    threadId &&
      !sessions.some((session) => session.id === threadId) &&
      !(
        threadLookupSettled?.agent === resolvedAgentId &&
        threadLookupSettled?.thread === threadId
      ),
  );
  useEffect(() => {
    ensureThreadAttemptRef.current = null;
  }, [resolvedAgentId]);

  useEffect(() => {
    if (!resolvedAgentId || !threadId || sessionsLoading) return;
    if (isPendingThread(threadId)) {
      if (sessions.some((s) => s.id === threadId)) {
        clearPendingThread(threadId);
      }
      return;
    }
    if (sessions.some((s) => s.id === threadId)) {
      ensureThreadAttemptRef.current = null;
      return;
    }
    // Thread missing from the visible page (or list is empty after load).
    // Probe the API — only rewrite the URL when the probe confirms absence.
    // Do not treat a still-loading / failed list as "deleted".
    const attemptKey = `${resolvedAgentId}:${threadId}`;
    if (ensureThreadAttemptRef.current === attemptKey) {
      return;
    }
    ensureThreadAttemptRef.current = attemptKey;
    void ensureThreadInList(threadId).then((result) => {
      if (ensureThreadAttemptRef.current !== attemptKey) return;
      // Only rewrite when the probe confirms absence — keep URL on found/unknown.
      // A confirmed-missing thread navigates away, so only the kept URLs settle
      // the lookup and let a failed history surface its retry affordance.
      if (result !== "missing") {
        setThreadLookupSettled({ agent: resolvedAgentId, thread: threadId });
        return;
      }
      const preferred = pickPreferredSession(sessions);
      if (preferred) {
        void octopThreadsApi
          .rebind(resolvedAgentId, preferred.id)
          .catch(() => {});
        navigate(`/chat/${resolvedAgentId}/${preferred.id}`, { replace: true });
      } else {
        navigate(`/chat/${resolvedAgentId}`, { replace: true });
      }
    });
  }, [
    resolvedAgentId,
    threadId,
    sessions,
    sessionsLoading,
    navigate,
    ensureThreadInList,
  ]);

  return { threadLookupPending };
}
