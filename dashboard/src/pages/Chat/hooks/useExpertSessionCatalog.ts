import { useCallback, useEffect, useMemo, useState } from "react";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import type { OctopAgent } from "../../../context/AgentContext";
import { isAgentChatReady } from "../../../utils/agentError";
import { sortSessions, toSession, type Session } from "./useSessions";

/** Default threads per expert for the grouped rail (enough to fill a group). */
export const CATALOG_THREAD_LIMIT = 30;
/** How many threads to scan per expert while the nav search box is active. */
export const SEARCH_THREAD_LIMIT = 100;

interface ExpertSessionCatalogOptions {
  /** Keep false until the caller needs titles (search, grouped sections). */
  enabled?: boolean;
  /** Threads fetched per expert; omit for {@link CATALOG_THREAD_LIMIT}. */
  limit?: number;
}

/**
 * Session titles for experts other than the one already loaded in the chat
 * page. Used by the grouped rail and by nav search.
 */
export function useExpertSessionCatalog(
  agents: readonly OctopAgent[],
  options: ExpertSessionCatalogOptions = {},
) {
  const { enabled = true, limit = CATALOG_THREAD_LIMIT } = options;
  const [byAgent, setByAgent] = useState<Record<string, Session[]>>({});
  const [loading, setLoading] = useState(false);
  const agentKey = useMemo(
    () =>
      agents
        .filter((agent) => isAgentChatReady(agent.state))
        .map((agent) => agent.agent_id)
        .sort()
        .join(","),
    [agents],
  );

  useEffect(() => {
    if (!enabled || !agentKey) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const ids = agentKey.split(",").filter(Boolean);
    void Promise.all(
      ids.map(async (id) => {
        try {
          const rows = await octopThreadsApi.list(id, limit);
          return [id, sortSessions(rows.map(toSession))] as const;
        } catch {
          return [id, [] as Session[]] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setByAgent(Object.fromEntries(entries));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, agentKey, limit]);

  const patch = useCallback(
    (agentId: string, updater: (prev: Session[]) => Session[]) => {
      setByAgent((prev) => ({
        ...prev,
        [agentId]: sortSessions(updater(prev[agentId] ?? [])),
      }));
    },
    [],
  );

  return { byAgent, loading, patch };
}
