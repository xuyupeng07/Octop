import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dropdown, Tooltip } from "antd";
import type { MenuProps } from "antd";
import {
  ChevronRight,
  FoldVertical,
  GitFork,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Share2,
  Trash2,
  UnfoldVertical,
} from "lucide-react";
import cx from "classnames";
import type { OctopAgent } from "../../../context/AgentContext";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import {
  confirmDeleteConversation,
  deleteConversation,
} from "../utils/deleteConversation";
import { isAgentChatReady } from "../../../utils/agentError";
import { useServerTimezone } from "../../../hooks/useServerTimezone";
import { useMinuteTick } from "../../../hooks/useMinuteTick";
import {
  formatSessionTime,
  sessionTimeLabel,
} from "../../../utils/sessionTime";
import { isImeComposing } from "../../../utils/ime";
import SearchField from "../../../components/SearchField";
import { sortSessions, toSession, type Session } from "../hooks/useSessions";
import { openAgentUnread } from "../utils/openUnreadSession";
import { saveSessionShared } from "../utils/shareSession";
import { formatThreadTitle } from "../utils/threadTitle";
import { onSessionEvent } from "../hooks/chatStore";
import {
  SEARCH_THREAD_LIMIT,
  useExpertSessionCatalog,
} from "../hooks/useExpertSessionCatalog";
import { useHiddenSharedExperts } from "../hooks/useHiddenSharedExperts";
import HiddenExpertsToggle from "./HiddenExpertsToggle";
import {
  ChatNavSectionAction,
  ChatNavSectionBody,
  ChatNavSectionHeader,
} from "./ChatNavSection";
import { usePinnedExperts } from "../hooks/usePinnedExperts";
import { useSessionWorkIds } from "../hooks/useSessionWorkIds";
import { sortExpertsByPin } from "../utils/pinnedExpertsPrefs";
import AgentUnreadBadge from "./AgentUnreadBadge";
import {
  expertVisibleInNavSearch,
  matchesNavQuery,
} from "../utils/navSessionSearch";
import {
  resolveSessionWorkStatus,
  type SessionWorkStatus,
} from "../utils/sessionWorkStatus";
import RemoteExpertHint from "./RemoteExpertHint";
import SessionShareMark from "./SessionShareMark";
import SessionWorkStatusIcon from "./SessionWorkStatusIcon";
import TeamChatBadge from "./TeamChatBadge";
import { isTeamAgent } from "../../../utils/teamAgent";
import ExpertNameLabel from "./ExpertNameLabel";
import ExpertNavActions, { ExpertPinMark } from "./ExpertNavActions";
import ChatEditExpertDrawer, {
  canEditExpertFromChat,
} from "./ChatEditExpertDrawer";
import styles from "../index.module.less";

/** Default preview size per expert in minimal nav (matches session page size). */
export const MINIMAL_AGENT_SESSION_PREVIEW = 10;

/** Flat "recent chats" rows shown before "查看更多". */
const RECENT_PREVIEW_COUNT = 8;

function storedPreviewLimit(
  limits: Record<string, number>,
  agentId: string,
): number {
  return limits[agentId] ?? MINIMAL_AGENT_SESSION_PREVIEW;
}

/** One extra row tells us whether another page exists, same as the classic list. */
async function fetchAgentPreview(
  agentId: string,
  limit: number,
): Promise<{ sessions: Session[]; hasMore: boolean }> {
  const rows = await octopThreadsApi.list(agentId, limit + 1);
  return {
    sessions: sortSessions(rows.slice(0, limit).map(toSession)),
    hasMore: rows.length > limit,
  };
}

const FOLDER_COLLAPSED_KEY = "octop:minimal-agent-folders-collapsed";
/** Set once, after every expert has been default-collapsed for the first time. */
const FOLDER_SEEDED_KEY = "octop:minimal-agent-folders-seeded-v1";

function loadCollapsedFolders(): Set<string> {
  try {
    const raw = localStorage.getItem(FOLDER_COLLAPSED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x): x is string => typeof x === "string"));
    }
  } catch {
    /* ignore */
  }
  return new Set();
}

function saveCollapsedFolders(collapsed: Set<string>) {
  try {
    localStorage.setItem(FOLDER_COLLAPSED_KEY, JSON.stringify([...collapsed]));
  } catch {
    /* ignore */
  }
}

interface MinimalAgentSessionNavProps {
  agents: OctopAgent[];
  activeId: string | null;
  activeAgentId: string | null;
  /** Live sessions for the currently active agent (keeps nav in sync). */
  activeSessions: Session[];
  onSelect: (sessionId: string, agentId: string) => void;
  onAgentSelect: (agentId: string) => void;
  /** Start a fresh (unsaved) chat with the given expert. */
  onNewChat: (agentId: string) => void;
  onDeleteActive: (id: string) => void | Promise<boolean | null | void>;
  onRenameActive: (id: string, name: string) => void;
  onPinActive: (id: string, pinned: boolean) => void;
  onFork: (id: string, agentId?: string | null) => void;
  activeForkDisabled?: boolean;
  activeForkDisabledHint?: string;
}

const PreviewSessionRow = memo(function PreviewSessionRow({
  session,
  isActive,
  timeLabel = "",
  workStatus,
  onSelect,
  onDelete,
  onRename,
  onPin,
  onFork,
  onContribute,
  shareable,
  forkDisabled,
  forkDisabledHint,
}: {
  session: Session;
  isActive: boolean;
  /** Relative "last active" text rendered at the end of the row. */
  timeLabel?: string;
  workStatus: SessionWorkStatus;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void | Promise<boolean | null | void>;
  onRename: (id: string, name: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onFork: (id: string) => void;
  onContribute: (id: string, contributed: boolean) => void;
  shareable: boolean;
  forkDisabled?: boolean;
  forkDisabledHint?: string;
}) {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(session.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) setEditValue(session.name);
  }, [session.name, isEditing]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const commitEdit = useCallback(() => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== session.name) {
      onRename(session.id, trimmed);
    } else {
      setEditValue(session.name);
    }
    setIsEditing(false);
  }, [editValue, session.name, session.id, onRename]);

  const itemForkDisabled = Boolean(forkDisabled) || !session.hasMessages;
  const itemForkHint = !session.hasMessages
    ? t("chat.forkNoAssistant")
    : forkDisabledHint;
  const owned = session.owned !== false;

  const menuItems: MenuProps["items"] = owned
    ? [
        ...(shareable
          ? [
              {
                key: "contribute",
                label: session.contributed
                  ? t("chat.uncontribute", "取消共享")
                  : t("chat.contribute", "共享会话"),
                icon: <Share2 size={14} />,
                onClick: (event: { domEvent: { stopPropagation(): void } }) => {
                  event.domEvent.stopPropagation();
                  onContribute(session.id, !session.contributed);
                },
              },
            ]
          : []),
        {
          key: "pin",
          label: session.pinned
            ? t("chat.unpin", "取消置顶")
            : t("chat.pin", "置顶"),
          icon: session.pinned ? <PinOff size={14} /> : <Pin size={14} />,
          onClick: ({ domEvent }) => {
            domEvent.stopPropagation();
            onPin(session.id, !session.pinned);
          },
        },
        {
          key: "fork",
          label: t("chat.fork", "分叉"),
          icon: <GitFork size={14} />,
          disabled: itemForkDisabled,
          title: itemForkDisabled && itemForkHint ? itemForkHint : undefined,
          onClick: ({ domEvent }) => {
            domEvent.stopPropagation();
            onFork(session.id);
          },
        },
        {
          key: "rename",
          label: t("common.rename"),
          icon: <Pencil size={14} />,
          onClick: ({ domEvent }) => {
            domEvent.stopPropagation();
            setIsEditing(true);
          },
        },
        {
          key: "delete",
          label: t("common.delete", "Delete"),
          icon: <Trash2 size={14} />,
          danger: true,
          onClick: ({ domEvent }) => {
            domEvent.stopPropagation();
            confirmDeleteConversation(t, () => onDelete(session.id));
          },
        },
      ]
    : [];

  return (
    <div
      className={cx(
        styles.sessionRow,
        styles.sessionRowCompact,
        isActive && styles.sessionRowActive,
        session.pinned && styles.sessionRowPinned,
      )}
      onClick={() => {
        if (!isEditing) onSelect(session.id);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !isEditing) onSelect(session.id);
      }}
    >
      {isEditing ? (
        <input
          ref={inputRef}
          className={styles.sessionNameInput}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (isImeComposing(e)) return;
            if (e.key === "Enter") commitEdit();
            if (e.key === "Escape") {
              setEditValue(session.name);
              setIsEditing(false);
            }
          }}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <>
          <span className={styles.sessionRowLead}>
            <SessionWorkStatusIcon status={workStatus} />
          </span>
          <span className={styles.sessionRowTitleGroup}>
            <span className={styles.sessionRowTitle}>{session.name}</span>
            <SessionShareMark
              contributed={session.contributed}
              owned={session.owned}
            />
          </span>
          {timeLabel ? (
            <span className={styles.sessionRowTime}>{timeLabel}</span>
          ) : null}
          {session.pinned ? (
            <span
              className={styles.sessionRowPinIndicator}
              title={t("chat.unpin")}
            >
              <Pin size={12} strokeWidth={2} />
            </span>
          ) : null}
          {menuItems && menuItems.length > 0 ? (
            <Dropdown
              menu={{ items: menuItems }}
              trigger={["click"]}
              placement="bottomRight"
            >
              <Tooltip title={t("common.more", "More")} mouseEnterDelay={0.35}>
                <button
                  type="button"
                  className={styles.sessionRowMore}
                  aria-label={t("common.more", "More")}
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal size={15} />
                </button>
              </Tooltip>
            </Dropdown>
          ) : null}
        </>
      )}
    </div>
  );
});

export default function MinimalAgentSessionNav({
  agents,
  activeId,
  activeAgentId,
  activeSessions,
  onSelect,
  onAgentSelect,
  onNewChat,
  onDeleteActive,
  onRenameActive,
  onPinActive,
  onFork,
  activeForkDisabled,
  activeForkDisabledHint,
}: MinimalAgentSessionNavProps) {
  const { t } = useTranslation();
  const tz = useServerTimezone();
  const nowMs = useMinuteTick();
  const [byAgent, setByAgent] = useState<Record<string, Session[]>>({});
  const [hasMoreByAgent, setHasMoreByAgent] = useState<Record<string, boolean>>(
    {},
  );
  const [loadingMoreByAgent, setLoadingMoreByAgent] = useState<
    Record<string, boolean>
  >({});
  /** Experts whose conversation list was paged past the default preview. */
  const [expandedByAgent, setExpandedByAgent] = useState<
    Record<string, boolean>
  >({});
  const limitsRef = useRef<Record<string, number>>({});
  const requestedLimitsRef = useRef<Record<string, number>>({});
  const requestIdsRef = useRef<Record<string, number>>({});
  const loadingMoreRef = useRef<Set<string>>(new Set());
  const rosterRef = useRef("");
  const liveWorkingIds = useSessionWorkIds();
  const [loading, setLoading] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => {
    const stored = loadCollapsedFolders();
    let seeded = false;
    try {
      seeded = localStorage.getItem(FOLDER_SEEDED_KEY) === "1";
    } catch {
      /* ignore */
    }
    if (!seeded && agents.length > 0) {
      for (const agent of agents) stored.add(agent.agent_id);
      saveCollapsedFolders(stored);
      try {
        localStorage.setItem(FOLDER_SEEDED_KEY, "1");
      } catch {
        /* ignore */
      }
    }
    return stored;
  });
  const agentKey = useMemo(
    () =>
      [...agents]
        .map((a) => a.agent_id)
        .sort()
        .join(","),
    [agents],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [editAgent, setEditAgent] = useState<OctopAgent | null>(null);
  const [showingHidden, setShowingHidden] = useState(false);
  const [recentExpanded, setRecentExpanded] = useState(false);
  const { pinnedIds, isPinned, togglePin } = usePinnedExperts();
  const { filterVisible, pickHidden, hide, unhide, canHide } =
    useHiddenSharedExperts();
  const hiddenAgents = useMemo(
    () => sortExpertsByPin(pickHidden(agents), pinnedIds, "recent"),
    [agents, pickHidden, pinnedIds],
  );
  const sortedAgents = useMemo(
    () => sortExpertsByPin(filterVisible(agents), pinnedIds, "recent"),
    [agents, filterVisible, pinnedIds],
  );
  const searching = searchQuery.trim().length > 0;
  const catalog = useExpertSessionCatalog(sortedAgents, {
    enabled: searching,
    limit: SEARCH_THREAD_LIMIT,
  });
  /** Section bodies can be collapsed; both start open. */
  const [recentSectionOpen, setRecentSectionOpen] = useState(true);
  const [groupSectionOpen, setGroupSectionOpen] = useState(true);
  const visibleAgents = useMemo(() => {
    if (!searching) return sortedAgents;
    return sortedAgents.filter((agent) => {
      const own =
        agent.agent_id === activeAgentId && activeSessions.length > 0
          ? activeSessions
          : catalog.byAgent[agent.agent_id] ?? byAgent[agent.agent_id] ?? [];
      return expertVisibleInNavSearch(
        agent.name,
        own.map((session) => session.name),
        searchQuery,
      );
    });
  }, [
    activeAgentId,
    activeSessions,
    byAgent,
    catalog.byAgent,
    searchQuery,
    searching,
    sortedAgents,
  ]);
  const listedHiddenAgents = useMemo(() => {
    if (!showingHidden) return [];
    const shown = new Set(visibleAgents.map((agent) => agent.agent_id));
    return hiddenAgents.filter((agent) => {
      if (shown.has(agent.agent_id)) return false;
      if (!searching) return true;
      return matchesNavQuery(agent.name, searchQuery);
    });
  }, [hiddenAgents, searchQuery, searching, showingHidden, visibleAgents]);
  const navBlocks = useMemo(() => {
    const blocks: Array<
      | { kind: "agent"; agent: OctopAgent; key: string }
      | { kind: "toggle"; key: string }
    > = visibleAgents.map((agent) => ({
      kind: "agent",
      agent,
      key: agent.agent_id,
    }));
    if (hiddenAgents.length === 0) return blocks;
    blocks.push({ kind: "toggle", key: "hidden-toggle" });
    if (showingHidden) {
      for (const agent of listedHiddenAgents) {
        blocks.push({
          kind: "agent",
          agent,
          key: `hidden-${agent.agent_id}`,
        });
      }
    }
    return blocks;
  }, [hiddenAgents.length, listedHiddenAgents, showingHidden, visibleAgents]);

  /** Newest conversations across every expert, for the flat "recent" block. */
  const recentRows = useMemo(() => {
    const rows: Array<{ agent: OctopAgent; session: Session }> = [];
    for (const agent of visibleAgents) {
      let source = searching
        ? catalog.byAgent[agent.agent_id] ?? byAgent[agent.agent_id] ?? []
        : byAgent[agent.agent_id] ?? [];
      // The preview merge lands after the first paint; read the live store
      // directly so a brand-new conversation shows in 最近对话 immediately.
      if (agent.agent_id === activeAgentId && activeSessions.length > 0) {
        const seen = new Set(source.map((session) => session.id));
        source = [
          ...source,
          ...activeSessions.filter((session) => !seen.has(session.id)),
        ];
      }
      for (const session of source) {
        if (searching && !matchesNavQuery(session.name, searchQuery)) continue;
        rows.push({ agent, session });
      }
    }
    rows.sort((a, b) => {
      if (a.session.pinned !== b.session.pinned) {
        return a.session.pinned ? -1 : 1;
      }
      const aTime = a.session.updatedAt ? Date.parse(a.session.updatedAt) : 0;
      const bTime = b.session.updatedAt ? Date.parse(b.session.updatedAt) : 0;
      if (aTime !== bTime) return bTime - aTime;
      return b.session.id.localeCompare(a.session.id);
    });
    return rows;
  }, [
    activeAgentId,
    activeId,
    activeSessions,
    byAgent,
    catalog.byAgent,
    searchQuery,
    searching,
    visibleAgents,
  ]);
  const activeRecent =
    activeAgentId && activeId
      ? recentRows.find(
          (row) =>
            row.agent.agent_id === activeAgentId && row.session.id === activeId,
        )
      : undefined;
  const recentBase =
    searching || recentExpanded
      ? recentRows
      : recentRows.slice(0, RECENT_PREVIEW_COUNT);
  const recentVisible =
    activeRecent && !recentBase.includes(activeRecent)
      ? [activeRecent, ...recentBase].slice(
          0,
          searching || recentExpanded ? undefined : RECENT_PREVIEW_COUNT,
        )
      : recentBase;
  const recentHidden = searching
    ? 0
    : Math.max(0, recentRows.length - RECENT_PREVIEW_COUNT);

  /** True when every listed expert's folder is collapsed. */
  const allFoldersCollapsed = useMemo(
    () =>
      visibleAgents.length > 0 &&
      visibleAgents.every((agent) => collapsedFolders.has(agent.agent_id)),
    [collapsedFolders, visibleAgents],
  );

  const toggleAllFolders = useCallback(() => {
    // Expanding every folder is useless while the section itself is folded.
    if (allFoldersCollapsed) setGroupSectionOpen(true);
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (allFoldersCollapsed) {
        for (const agent of visibleAgents) next.delete(agent.agent_id);
      } else {
        for (const agent of visibleAgents) next.add(agent.agent_id);
      }
      saveCollapsedFolders(next);
      return next;
    });
  }, [allFoldersCollapsed, visibleAgents]);

  // Seed the collapsed state once when the roster arrives asynchronously.
  useEffect(() => {
    if (!agentKey) return;
    let seeded = false;
    try {
      seeded = localStorage.getItem(FOLDER_SEEDED_KEY) === "1";
    } catch {
      /* ignore */
    }
    if (seeded) return;
    const ids = agentKey.split(",").filter(Boolean);
    if (ids.length === 0) return;
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      saveCollapsedFolders(next);
      return next;
    });
    try {
      localStorage.setItem(FOLDER_SEEDED_KEY, "1");
    } catch {
      /* ignore */
    }
  }, [agentKey]);

  /** Clicking the expert row toggles the folder; opening also selects it. */
  const toggleFolderAndSelect = useCallback(
    (agentId: string) => {
      const willOpen = collapsedFolders.has(agentId);
      setCollapsedFolders((prev) => {
        const next = new Set(prev);
        if (next.has(agentId)) next.delete(agentId);
        else next.add(agentId);
        saveCollapsedFolders(next);
        return next;
      });
      // Collapsing must not steal the open conversation; only opening selects.
      if (willOpen) onAgentSelect(agentId);
    },
    [collapsedFolders, onAgentSelect],
  );

  const applyPreview = useCallback(
    (
      agentId: string,
      page: { sessions: Session[]; hasMore: boolean },
      limit: number,
    ) => {
      limitsRef.current[agentId] = limit;
      setByAgent((prev) => ({ ...prev, [agentId]: page.sessions }));
      setHasMoreByAgent((prev) => ({ ...prev, [agentId]: page.hasMore }));
    },
    [],
  );

  const refreshAgentPreview = useCallback(
    async (agentId: string, limit?: number) => {
      if (!agentId) return;
      const pageSize =
        limit ??
        requestedLimitsRef.current[agentId] ??
        storedPreviewLimit(limitsRef.current, agentId);
      const requestId = (requestIdsRef.current[agentId] ?? 0) + 1;
      requestIdsRef.current[agentId] = requestId;
      try {
        const page = await fetchAgentPreview(agentId, pageSize);
        if (requestIdsRef.current[agentId] !== requestId) return;
        if (!rosterRef.current.split(",").includes(agentId)) return;
        applyPreview(agentId, page, pageSize);
      } catch {
        /* keep the previous page; the expand button stays clickable */
      }
    },
    [applyPreview],
  );

  const loadMore = useCallback(
    async (agentId: string) => {
      if (loadingMoreRef.current.has(agentId)) return;
      loadingMoreRef.current.add(agentId);
      const limit =
        storedPreviewLimit(limitsRef.current, agentId) +
        MINIMAL_AGENT_SESSION_PREVIEW;
      requestedLimitsRef.current[agentId] = limit;
      setLoadingMoreByAgent((prev) => ({ ...prev, [agentId]: true }));
      try {
        await refreshAgentPreview(agentId, limit);
        setExpandedByAgent((prev) => ({ ...prev, [agentId]: true }));
      } finally {
        delete requestedLimitsRef.current[agentId];
        loadingMoreRef.current.delete(agentId);
        setLoadingMoreByAgent((prev) => ({ ...prev, [agentId]: false }));
      }
    },
    [refreshAgentPreview],
  );

  /** Back to the default preview size, keeping the expert folder open. */
  const collapsePreview = useCallback(
    (agentId: string) => {
      delete limitsRef.current[agentId];
      delete requestedLimitsRef.current[agentId];
      setExpandedByAgent((prev) => ({ ...prev, [agentId]: false }));
      void refreshAgentPreview(agentId, MINIMAL_AGENT_SESSION_PREVIEW);
    },
    [refreshAgentPreview],
  );

  const timeLabelFor = useCallback(
    (session: Session) =>
      formatSessionTime(
        sessionTimeLabel(session.updatedAt, tz, new Date(nowMs)),
        t,
      ),
    [nowMs, t, tz],
  );

  // Fetch preview threads for every expert (independent of classic session store).
  // Keep each expert's already-expanded page size across roster refreshes.
  useEffect(() => {
    rosterRef.current = agentKey;
    if (!agentKey) {
      setByAgent({});
      setHasMoreByAgent({});
      setLoading(false);
      return;
    }
    const ids = new Set(agentKey.split(",").filter(Boolean));
    setByAgent((prev) => {
      if (Object.keys(prev).every((id) => ids.has(id))) return prev;
      const next: Record<string, Session[]> = {};
      for (const id of ids) {
        if (prev[id]) next[id] = prev[id];
      }
      return next;
    });
    setHasMoreByAgent((prev) => {
      if (Object.keys(prev).every((id) => ids.has(id))) return prev;
      const next: Record<string, boolean> = {};
      for (const id of ids) {
        if (id in prev) next[id] = prev[id];
      }
      return next;
    });
    let cancelled = false;
    setLoading(true);
    void (async () => {
      await Promise.all([...ids].map((id) => refreshAgentPreview(id)));
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [agentKey, refreshAgentPreview]);

  // Keep the active expert aligned with the live session store.
  // Skip empty lists — a host that passes [] must not wipe fetched previews
  // when the user selects a session. Merge instead of replacing so an
  // expanded page is not clipped back to the live first page.
  useEffect(() => {
    if (!activeAgentId || activeSessions.length === 0) return;
    const agentId = activeAgentId;
    setByAgent((prev) => {
      const limit = storedPreviewLimit(limitsRef.current, agentId);
      const merged = new Map(
        (prev[agentId] ?? []).map((session) => [session.id, session]),
      );
      for (const session of activeSessions) merged.set(session.id, session);
      return {
        ...prev,
        [agentId]: sortSessions([...merged.values()]).slice(0, limit),
      };
    });
  }, [activeAgentId, activeSessions]);

  useEffect(() => {
    return onSessionEvent((event) => {
      if (event.kind === "sessionDeleted") {
        const { sessionId } = event;
        setByAgent((prev) => {
          const next: Record<string, Session[]> = {};
          for (const [aid, list] of Object.entries(prev)) {
            next[aid] = list.filter((s) => s.id !== sessionId);
          }
          return next;
        });
        return;
      }
      const target = event.agentId || activeAgentId;
      if (target) void refreshAgentPreview(target);
    });
  }, [activeAgentId, refreshAgentPreview]);

  const patchLocal = useCallback(
    (agentId: string, updater: (prev: Session[]) => Session[]) => {
      setByAgent((prev) => ({
        ...prev,
        [agentId]: sortSessions(updater(prev[agentId] ?? [])).slice(
          0,
          storedPreviewLimit(limitsRef.current, agentId),
        ),
      }));
      catalog.patch(agentId, updater);
    },
    [catalog.patch],
  );

  const handleDelete = useCallback(
    async (agentId: string, sessionId: string) => {
      if (agentId === activeAgentId) {
        const deleted = await onDeleteActive(sessionId);
        if (deleted !== true) return deleted;
        patchLocal(agentId, (prev) => prev.filter((s) => s.id !== sessionId));
        return true;
      }
      const deleted = await deleteConversation(agentId, sessionId, t);
      if (deleted !== true) return deleted;
      patchLocal(agentId, (prev) => prev.filter((s) => s.id !== sessionId));
      return true;
    },
    [activeAgentId, onDeleteActive, patchLocal, t],
  );

  const handleRename = useCallback(
    (agentId: string, sessionId: string, name: string) => {
      const next = formatThreadTitle(name) || name.trim();
      if (!next) return;
      if (agentId === activeAgentId) {
        onRenameActive(sessionId, next);
      } else {
        void octopThreadsApi.rename(agentId, sessionId, next).catch(() => {});
      }
      patchLocal(agentId, (prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, name: next } : s)),
      );
    },
    [activeAgentId, onRenameActive, patchLocal],
  );

  const handlePin = useCallback(
    (agentId: string, sessionId: string, pinned: boolean) => {
      if (agentId === activeAgentId) {
        onPinActive(sessionId, pinned);
      } else {
        void octopThreadsApi
          .patch(agentId, sessionId, { pinned })
          .catch(() => {});
      }
      patchLocal(agentId, (prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, pinned } : s)),
      );
    },
    [activeAgentId, onPinActive, patchLocal],
  );

  const handleContribute = useCallback(
    (agentId: string, sessionId: string, contributed: boolean) => {
      void saveSessionShared(
        agentId,
        sessionId,
        contributed,
        () => {
          patchLocal(agentId, (prev) =>
            prev.map((session) =>
              session.id === sessionId ? { ...session, contributed } : session,
            ),
          );
        },
        t("chat.shareFailed", "没能改共享状态，请再试一次"),
      );
    },
    [patchLocal, t],
  );

  return (
    <div className={cx(styles.sessionList, styles.minimalAgentNav)}>
      <ChatEditExpertDrawer
        agent={editAgent}
        onClose={() => setEditAgent(null)}
      />
      <div className={styles.sessionSearchWrap}>
        <SearchField
          size="sm"
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={t("chat.searchSessions", "搜索会话")}
        />
      </div>
      {/* The search stays put; only the sections below scroll. */}
      <div className={styles.minimalNavScroll}>
        {recentRows.length > 0 ? (
          <section className={styles.navSection}>
            <ChatNavSectionHeader
              title={t("chat.recentChats", "最近对话")}
              open={recentSectionOpen}
              onToggle={() => setRecentSectionOpen((open) => !open)}
            />
            <ChatNavSectionBody open={recentSectionOpen}>
              {recentVisible.map(({ agent, session }) => (
                <PreviewSessionRow
                  key={`recent-${agent.agent_id}-${session.id}`}
                  session={session}
                  isActive={
                    session.id === activeId && agent.agent_id === activeAgentId
                  }
                  timeLabel={
                    timeLabelFor(session) ||
                    (session.id === activeId && agent.agent_id === activeAgentId
                      ? t("chat.sessionTime.now", "刚刚")
                      : "")
                  }
                  workStatus={resolveSessionWorkStatus(session, liveWorkingIds)}
                  onSelect={(id) => onSelect(id, agent.agent_id)}
                  onDelete={(id) => handleDelete(agent.agent_id, id)}
                  onRename={(id, name) =>
                    handleRename(agent.agent_id, id, name)
                  }
                  onPin={(id, pinned) => handlePin(agent.agent_id, id, pinned)}
                  onContribute={(id, contributed) =>
                    handleContribute(agent.agent_id, id, contributed)
                  }
                  shareable={Boolean(agent.is_shared)}
                  onFork={(id) => onFork(id, agent.agent_id)}
                  forkDisabled={
                    session.id === activeId && agent.agent_id === activeAgentId
                      ? activeForkDisabled
                      : undefined
                  }
                  forkDisabledHint={
                    session.id === activeId && agent.agent_id === activeAgentId
                      ? activeForkDisabledHint
                      : undefined
                  }
                />
              ))}
              {!searching && (recentHidden > 0 || recentExpanded) ? (
                <div className={styles.sessionListToggleRow}>
                  {recentExpanded ? (
                    <button
                      type="button"
                      className={styles.sessionListToggleButton}
                      onClick={() => setRecentExpanded(false)}
                    >
                      {t("chat.collapse", "收起")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.sessionListToggleButton}
                      onClick={() => setRecentExpanded(true)}
                    >
                      {`${t("chat.viewMore", "查看更多")} (${recentHidden})`}
                    </button>
                  )}
                </div>
              ) : null}
            </ChatNavSectionBody>
          </section>
        ) : null}
        {visibleAgents.length === 0 && searching ? (
          <div className={styles.minimalAgentEmpty}>
            {catalog.loading
              ? t("common.loading")
              : t("chat.noSearchResults", "没有匹配的会话")}
          </div>
        ) : null}
        {visibleAgents.length === 0 &&
        !searching &&
        !loading &&
        hiddenAgents.length === 0 ? (
          <div className={styles.minimalAgentEmpty}>
            {t("chat.noAgentsHint")}
          </div>
        ) : null}
        {visibleAgents.length > 0 || hiddenAgents.length > 0 ? (
          <section className={styles.navSection}>
            <ChatNavSectionHeader
              title={t("chat.expertGroups", "专家分组")}
              open={groupSectionOpen}
              onToggle={() => setGroupSectionOpen((open) => !open)}
              actions={
                <Tooltip
                  title={
                    allFoldersCollapsed
                      ? t("chat.expandAllGroups", "展开所有分组")
                      : t("chat.collapseAllGroups", "折叠所有分组")
                  }
                  mouseEnterDelay={0.35}
                >
                  <span>
                    <ChatNavSectionAction
                      label={
                        allFoldersCollapsed
                          ? t("chat.expandAllGroups", "展开所有分组")
                          : t("chat.collapseAllGroups", "折叠所有分组")
                      }
                      onClick={toggleAllFolders}
                    >
                      {allFoldersCollapsed ? (
                        <UnfoldVertical size={14} />
                      ) : (
                        <FoldVertical size={14} />
                      )}
                    </ChatNavSectionAction>
                  </span>
                </Tooltip>
              }
            />
            <ChatNavSectionBody open={groupSectionOpen}>
              {navBlocks.map((block) => {
                if (block.kind === "toggle") {
                  return (
                    <HiddenExpertsToggle
                      key={block.key}
                      expanded={showingHidden}
                      count={hiddenAgents.length}
                      onToggle={() => setShowingHidden((open) => !open)}
                    />
                  );
                }
                const agent = block.agent;
                const preview = byAgent[agent.agent_id] ?? [];
                const catalogList = catalog.byAgent[agent.agent_id] ?? [];
                const live =
                  agent.agent_id === activeAgentId && activeSessions.length > 0
                    ? activeSessions
                    : null;
                const source = searching
                  ? live && live.length >= catalogList.length
                    ? live
                    : catalogList.length > 0
                    ? catalogList
                    : preview
                  : preview;
                const list = searching
                  ? source.filter((session) =>
                      matchesNavQuery(session.name, searchQuery),
                    )
                  : source;
                const ready = isAgentChatReady(agent.state);
                const expanded = searching
                  ? list.length > 0
                  : !collapsedFolders.has(agent.agent_id);

                return (
                  <section
                    key={block.key}
                    className={styles.minimalAgentSection}
                  >
                    <div
                      className={styles.minimalAgentHeader}
                      onClick={() => toggleFolderAndSelect(agent.agent_id)}
                    >
                      <span className={styles.minimalAgentIconSlot}>
                        <Tooltip
                          title={
                            expanded
                              ? t("nav.collapseSidebar")
                              : t("nav.expandSidebar")
                          }
                          placement="right"
                          mouseEnterDelay={0.35}
                        >
                          <button
                            type="button"
                            className={styles.minimalAgentChevronBtn}
                            aria-expanded={expanded}
                            aria-label={
                              expanded
                                ? t("nav.collapseSidebar")
                                : t("nav.expandSidebar")
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleFolderAndSelect(agent.agent_id);
                            }}
                          >
                            <ChevronRight
                              size={14}
                              strokeWidth={2}
                              className={cx(
                                styles.minimalAgentChevron,
                                expanded && styles.minimalAgentChevronOpen,
                              )}
                              aria-hidden
                            />
                          </button>
                        </Tooltip>
                      </span>
                      <button
                        type="button"
                        className={styles.minimalAgentFolderBtn}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleFolderAndSelect(agent.agent_id);
                        }}
                      >
                        <span className={styles.agentNameCluster}>
                          <ExpertNameLabel
                            name={agent.name}
                            className={styles.minimalAgentName}
                          />
                          <ExpertPinMark pinned={isPinned(agent.agent_id)} />
                          <TeamChatBadge agent={agent} compact />
                          <RemoteExpertHint agent={agent} compact />
                        </span>
                      </button>
                      <AgentUnreadBadge
                        count={agent.unread_count ?? 0}
                        onOpen={() => {
                          void openAgentUnread(agent.agent_id, list, onSelect);
                        }}
                      />
                      <ExpertNavActions
                        variant="minimal"
                        pinned={isPinned(agent.agent_id)}
                        onTogglePin={() => togglePin(agent.agent_id)}
                        onNewChat={() => onNewChat(agent.agent_id)}
                        onEdit={
                          canEditExpertFromChat(agent)
                            ? () => setEditAgent(agent)
                            : undefined
                        }
                        editingTeam={isTeamAgent(agent)}
                        onHide={
                          canHide(agent) &&
                          !hiddenAgents.some(
                            (row) => row.agent_id === agent.agent_id,
                          )
                            ? () => hide(agent.agent_id)
                            : undefined
                        }
                        onUnhide={
                          hiddenAgents.some(
                            (row) => row.agent_id === agent.agent_id,
                          )
                            ? () => unhide(agent.agent_id)
                            : undefined
                        }
                      />
                    </div>

                    {expanded ? (
                      <div className={styles.minimalAgentSessions}>
                        {!ready ? (
                          <div className={styles.minimalAgentEmpty}>
                            {t("chat.agentNotRunningHint")}
                          </div>
                        ) : loading && list.length === 0 ? (
                          <div className={styles.minimalAgentEmpty}>
                            {t("common.loading")}
                          </div>
                        ) : list.length === 0 ? (
                          <div className={styles.minimalAgentEmpty}>
                            {t("chat.noSessionsYet", "直接发消息即可开始对话")}
                          </div>
                        ) : (
                          <>
                            {list.map((session) => (
                              <PreviewSessionRow
                                key={session.id}
                                session={session}
                                isActive={session.id === activeId}
                                timeLabel={timeLabelFor(session)}
                                workStatus={resolveSessionWorkStatus(
                                  session,
                                  liveWorkingIds,
                                )}
                                onSelect={(id) => onSelect(id, agent.agent_id)}
                                onDelete={(id) =>
                                  handleDelete(agent.agent_id, id)
                                }
                                onRename={(id, name) =>
                                  handleRename(agent.agent_id, id, name)
                                }
                                onPin={(id, pinned) =>
                                  handlePin(agent.agent_id, id, pinned)
                                }
                                onContribute={(id, contributed) =>
                                  handleContribute(
                                    agent.agent_id,
                                    id,
                                    contributed,
                                  )
                                }
                                shareable={Boolean(agent.is_shared)}
                                onFork={(id) => onFork(id, agent.agent_id)}
                                forkDisabled={
                                  session.id === activeId
                                    ? activeForkDisabled
                                    : undefined
                                }
                                forkDisabledHint={
                                  session.id === activeId
                                    ? activeForkDisabledHint
                                    : undefined
                                }
                              />
                            ))}
                            {!searching &&
                            (hasMoreByAgent[agent.agent_id] ||
                              expandedByAgent[agent.agent_id]) ? (
                              <div className={styles.sessionListToggleRow}>
                                {hasMoreByAgent[agent.agent_id] ? (
                                  <button
                                    type="button"
                                    className={styles.sessionListToggleButton}
                                    onClick={() =>
                                      void loadMore(agent.agent_id)
                                    }
                                    disabled={
                                      loadingMoreByAgent[agent.agent_id]
                                    }
                                  >
                                    {loadingMoreByAgent[agent.agent_id]
                                      ? t("common.loading")
                                      : t("chat.viewMore", "查看更多")}
                                  </button>
                                ) : null}
                                {expandedByAgent[agent.agent_id] ? (
                                  <>
                                    {hasMoreByAgent[agent.agent_id] ? (
                                      <span
                                        className={
                                          styles.sessionListToggleDivider
                                        }
                                        aria-hidden
                                      />
                                    ) : null}
                                    <button
                                      type="button"
                                      className={styles.sessionListToggleButton}
                                      onClick={() =>
                                        collapsePreview(agent.agent_id)
                                      }
                                    >
                                      {t("chat.collapse", "收起")}
                                    </button>
                                  </>
                                ) : null}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </ChatNavSectionBody>
          </section>
        ) : null}
      </div>
    </div>
  );
}
