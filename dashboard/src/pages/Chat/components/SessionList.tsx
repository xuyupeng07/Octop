import {
  memo,
  useCallback,
  useMemo,
  useState,
  useRef,
  useEffect,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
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
import SearchField from "../../../components/SearchField";
import { type Session } from "../hooks/useSessions";
import { saveSessionShared } from "../utils/shareSession";
import type { OctopAgent } from "../../../context/AgentContext";
import { isAgentChatReady } from "../../../utils/agentError";
import {
  confirmDeleteConversation,
  deleteConversation,
} from "../utils/deleteConversation";
import { isImeComposing } from "../../../utils/ime";
import { ExpertIcon } from "../../Experts/components/iconForName";
import {
  ManagedAvatarMark,
  managedRunnerId,
} from "../../Experts/components/ManagedAvatarMark";
import { useHiddenSharedExperts } from "../hooks/useHiddenSharedExperts";
import { useServerTimezone } from "../../../hooks/useServerTimezone";
import { useMinuteTick } from "../../../hooks/useMinuteTick";
import {
  formatSessionTime,
  sessionTimeLabel,
} from "../../../utils/sessionTime";
import HiddenExpertsToggle from "./HiddenExpertsToggle";
import {
  ChatNavSectionAction,
  ChatNavSectionBody,
  ChatNavSectionHeader,
} from "./ChatNavSection";
import SessionChannelIcon from "./SessionChannelIcon";
import SessionShareMark from "./SessionShareMark";
import SessionWorkStatusIcon from "./SessionWorkStatusIcon";
import SharedExpertHint from "./SharedExpertHint";
import RemoteExpertHint from "./RemoteExpertHint";
import TeamChatBadge from "./TeamChatBadge";
import { isTeamAgent } from "../../../utils/teamAgent";
import {
  CATALOG_THREAD_LIMIT,
  SEARCH_THREAD_LIMIT,
  useExpertSessionCatalog,
} from "../hooks/useExpertSessionCatalog";
import { usePinnedExperts } from "../hooks/usePinnedExperts";
import { useSessionWorkIds } from "../hooks/useSessionWorkIds";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import { formatThreadTitle } from "../utils/threadTitle";
import { firstLine } from "../utils/firstLine";
import {
  expertVisibleInNavSearch,
  matchesNavQuery,
} from "../utils/navSessionSearch";
import { sortExpertsByPin } from "../utils/pinnedExpertsPrefs";
import AgentUnreadBadge from "./AgentUnreadBadge";
import ExpertNameLabel from "./ExpertNameLabel";
import ExpertNavActions, { ExpertPinMark } from "./ExpertNavActions";
import ChatEditExpertDrawer, {
  canEditExpertFromChat,
} from "./ChatEditExpertDrawer";
import {
  resolveSessionWorkStatus,
  type SessionWorkStatus,
} from "../utils/sessionWorkStatus";
import SmoothCollapse from "../../../components/SmoothCollapse";
import styles from "../index.module.less";
import { openAgentUnread } from "../utils/openUnreadSession";

interface SessionItemProps {
  session: Session;
  isActive: boolean;
  /** Relative "last active" text rendered at the end of the row. */
  timeLabel?: string;
  workStatus?: SessionWorkStatus;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void | Promise<boolean | null | void>;
  onRename: (id: string, name: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onFork: (id: string) => void;
  onContribute: (id: string, contributed: boolean) => void;
  shareable: boolean;
  forkDisabled?: boolean;
  forkDisabledHint?: string;
}

export const SessionItem = memo(function SessionItem({
  session,
  isActive,
  timeLabel = "",
  workStatus = "idle",
  onSelect,
  onDelete,
  onRename,
  onPin,
  onFork,
  onContribute,
  shareable,
  forkDisabled,
  forkDisabledHint,
}: SessionItemProps) {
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
      <span className={styles.sessionRowLead}>
        {workStatus !== "idle" ? (
          <SessionWorkStatusIcon status={workStatus} />
        ) : (
          <SessionChannelIcon
            channelType={session.channelType}
            size={12}
            className={styles.sessionRowIcon}
          />
        )}
      </span>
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
          <span className={styles.sessionRowTitleGroup}>
            <span className={styles.sessionRowTitle}>{session.name}</span>
            <SessionShareMark
              contributed={session.contributed}
              owned={session.owned}
            />
          </span>
          <span className={styles.sessionRowTrailing}>
            {timeLabel ? (
              <span className={styles.sessionRowTime}>{timeLabel}</span>
            ) : null}
            {menuItems && menuItems.length > 0 ? (
              <Dropdown
                menu={{ items: menuItems }}
                trigger={["click"]}
                placement="bottomRight"
              >
                <Tooltip
                  title={t("common.more", "More")}
                  mouseEnterDelay={0.35}
                >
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
          </span>
          {session.pinned ? (
            <span
              className={styles.sessionRowPinIndicator}
              title={t("chat.unpin")}
            >
              <Pin size={12} strokeWidth={2} />
            </span>
          ) : null}
        </>
      )}
    </div>
  );
});

/**
 * Expert avatar that opens the right-hand expert-details drawer.
 *
 * An avatar is an identity affordance: clicking it shows who the expert is
 * without switching the open chat. When ``onOpen`` is absent (shared expert
 * viewers, or a host page without a profile drawer) it renders as the plain
 * decorative avatar it used to be.
 */
function ExpertProfileAvatar({
  className,
  style,
  label,
  onOpen,
  children,
}: {
  className: string;
  style: CSSProperties;
  label?: string;
  onOpen?: () => void;
  children: ReactNode;
}) {
  if (!onOpen) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <Tooltip title={label} mouseEnterDelay={0.35}>
      <button
        type="button"
        className={cx(className, styles.expertAvatarButton)}
        style={style}
        aria-label={label}
        onClick={(event) => {
          // The avatar opens details; the surrounding row keeps selecting.
          event.stopPropagation();
          onOpen();
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** How many conversations an expert shows before "查看更多". */
const SESSION_PREVIEW_COUNT = 5;

/** How many flat "recent" conversations the rail shows before "查看更多". */
const RECENT_PREVIEW_COUNT = 8;

interface AgentCardProps {
  agent: OctopAgent;
  sessions: Session[];
  activeId: string | null;
  searchQuery: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onFetchAllSessions: () => void;
  onSelect: (sessionId: string, agentId: string) => void;
  onNewChat: (agentId: string) => void;
  onDelete: (id: string) => void | Promise<boolean | null | void>;
  onRename: (id: string, name: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onFork: (id: string, agentId?: string | null) => void;
  onContribute: (id: string, contributed: boolean) => void;
  activeForkDisabled?: boolean;
  activeForkDisabledHint?: string;
  onHide?: () => void;
  onUnhide?: () => void;
  pinned?: boolean;
  onTogglePin?: () => void;
  onEdit?: () => void;
  /** Opens the expert-details drawer; absent when the viewer cannot see it. */
  onOpenProfile?: () => void;
  liveWorkingIds: ReadonlySet<string>;
  /** The tinted card is the expert whose conversation is open. */
  isActiveGroup?: boolean;
  /** Folder state, lifted so the section can collapse/expand every group. */
  expanded: boolean;
  onToggleExpand: (open: boolean) => void;
}

function ActiveAgentCard({
  agent,
  sessions,
  activeId,
  searchQuery,
  hasMore,
  loadingMore,
  onLoadMore,
  onFetchAllSessions,
  onSelect,
  onNewChat,
  onDelete,
  onRename,
  onPin,
  onFork,
  onContribute,
  activeForkDisabled,
  activeForkDisabledHint,
  onHide,
  onUnhide,
  pinned = false,
  onTogglePin,
  onEdit,
  onOpenProfile,
  liveWorkingIds,
  isActiveGroup = false,
  expanded,
  onToggleExpand,
}: AgentCardProps) {
  const { t } = useTranslation();
  const accent = agent.color || "#6366f1";
  const profileLabel = t(
    isTeamAgent(agent)
      ? "chat.agentProfile.openTeam"
      : "chat.agentProfile.open",
  );
  const descriptionLine = firstLine(agent.description);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.name.toLowerCase().includes(q));
  }, [sessions, searchQuery]);

  const fetchAllRequestedRef = useRef(false);
  useEffect(() => {
    const searching = Boolean(searchQuery.trim());
    if (!searching) {
      fetchAllRequestedRef.current = false;
      return;
    }
    if (fetchAllRequestedRef.current) return;
    fetchAllRequestedRef.current = true;
    onFetchAllSessions();
  }, [searchQuery, onFetchAllSessions]);

  const tz = useServerTimezone();
  const nowMs = useMinuteTick();
  const searching = Boolean(searchQuery.trim());
  const [showAllSessions, setShowAllSessions] = useState(false);
  const hiddenCount = searching
    ? 0
    : Math.max(0, filteredSessions.length - SESSION_PREVIEW_COUNT);
  const serverHasMore = hasMore && !searching;
  const showSessionToggle = !searching && (hiddenCount > 0 || serverHasMore);
  const visibleSessions = useMemo(() => {
    if (searching || showAllSessions) return filteredSessions;
    const preview = filteredSessions.slice(0, SESSION_PREVIEW_COUNT);
    if (activeId && !preview.some((session) => session.id === activeId)) {
      const active = filteredSessions.find(
        (session) => session.id === activeId,
      );
      if (active) preview.push(active);
    }
    return preview;
  }, [activeId, filteredSessions, searching, showAllSessions]);
  const sessionsEnabled = isAgentChatReady(agent.state);
  // A search deliberately reveals matches; otherwise the folder is opt-in.
  const showSessions = expanded || searching;
  /** Anywhere on the card toggles the folder; the tint follows in the parent. */
  const activate = () => onToggleExpand(!expanded);

  return (
    <div
      className={styles.agentCardActive}
      style={{
        ...(isActiveGroup
          ? {
              background: `${accent}08`,
              borderColor: `${accent}18`,
            }
          : undefined),
        cursor: "pointer",
      }}
      onClick={activate}
    >
      <div className={styles.agentCardProfile}>
        <button
          type="button"
          className={styles.expertGroupToggleBtn}
          aria-expanded={showSessions}
          aria-label={
            showSessions ? t("nav.collapseSidebar") : t("nav.expandSidebar")
          }
          onClick={(event) => {
            event.stopPropagation();
            activate();
          }}
        >
          <ChevronRight
            size={14}
            strokeWidth={2}
            className={cx(
              styles.expertGroupChevron,
              showSessions && styles.expertGroupChevronOpen,
            )}
            aria-hidden
          />
        </button>
        <SharedExpertHint agent={agent}>
          <ManagedAvatarMark runner={managedRunnerId(agent)}>
            <ExpertProfileAvatar
              className={styles.agentCardAvatar}
              style={
                {
                  color: accent,
                  "--agent-accent": accent,
                } as CSSProperties
              }
              label={profileLabel}
              onOpen={onOpenProfile}
            >
              <ExpertIcon
                iconUrl={agent.icon_url}
                iconName={agent.icon_name}
                size={agent.icon_url?.trim() ? 34 : 18}
              />
            </ExpertProfileAvatar>
          </ManagedAvatarMark>
        </SharedExpertHint>
        <div className={styles.agentCardInfo}>
          <div className={styles.agentCardNameRow}>
            <button
              type="button"
              className={styles.expertGroupNameBtn}
              onClick={(event) => {
                event.stopPropagation();
                activate();
              }}
            >
              <span className={styles.agentNameCluster}>
                <ExpertNameLabel
                  name={agent.name}
                  className={styles.agentCardName}
                />
                <ExpertPinMark pinned={pinned} />
                <TeamChatBadge agent={agent} compact />
                <RemoteExpertHint agent={agent} compact />
              </span>
            </button>
            <AgentUnreadBadge
              count={agent.unread_count ?? 0}
              onOpen={() => {
                void openAgentUnread(agent.agent_id, sessions, onSelect);
              }}
            />
            {onTogglePin ? (
              <ExpertNavActions
                variant="classic"
                pinned={pinned}
                onTogglePin={onTogglePin}
                onNewChat={() => onNewChat(agent.agent_id)}
                onHide={onHide}
                onUnhide={onUnhide}
                onEdit={onEdit}
                editingTeam={isTeamAgent(agent)}
              />
            ) : null}
          </div>
          {descriptionLine ? (
            <div className={styles.agentCardDescLine} title={descriptionLine}>
              {descriptionLine}
            </div>
          ) : null}
        </div>
      </div>

      {showSessions ? (
        <div
          className={styles.agentCardSessions}
          onClick={(event) => event.stopPropagation()}
        >
          {!sessionsEnabled ? (
            <div className={styles.agentCardSessionsEmpty}>
              {t("chat.agentNotRunningHint")}
            </div>
          ) : sessions.length === 0 ? (
            <div className={styles.agentCardSessionsEmpty}>
              {t("chat.noSessionsYet", "直接发消息即可开始对话")}
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className={styles.agentCardSessionsEmpty}>
              {t("chat.noSearchResults", "没有匹配的会话")}
            </div>
          ) : (
            <>
              {visibleSessions.map((s) => (
                <SessionItem
                  key={s.id}
                  session={s}
                  isActive={activeId === s.id}
                  timeLabel={formatSessionTime(
                    sessionTimeLabel(s.updatedAt, tz, new Date(nowMs)),
                    t,
                  )}
                  workStatus={resolveSessionWorkStatus(s, liveWorkingIds)}
                  onSelect={(id) => onSelect(id, agent.agent_id)}
                  onDelete={onDelete}
                  onRename={onRename}
                  onPin={onPin}
                  onContribute={onContribute}
                  shareable={Boolean(agent.is_shared)}
                  onFork={(id) => onFork(id, agent.agent_id)}
                  forkDisabled={
                    activeId === s.id ? activeForkDisabled : undefined
                  }
                  forkDisabledHint={
                    activeId === s.id ? activeForkDisabledHint : undefined
                  }
                />
              ))}
              {showSessionToggle ? (
                <div className={styles.sessionListToggleRow}>
                  {!showAllSessions || serverHasMore ? (
                    <button
                      type="button"
                      className={styles.sessionListToggleButton}
                      disabled={showAllSessions && loadingMore}
                      onClick={() => {
                        // Locally hidden rows first; then page in from the server.
                        if (showAllSessions || hiddenCount === 0) {
                          onLoadMore();
                        } else {
                          setShowAllSessions(true);
                        }
                      }}
                    >
                      {showAllSessions && loadingMore
                        ? t("common.loading")
                        : showAllSessions
                        ? t("chat.loadMore", "加载更多")
                        : `${t("chat.viewMore", "查看更多")}${
                            hiddenCount > 0 ? ` (${hiddenCount})` : ""
                          }`}
                    </button>
                  ) : null}
                  {showAllSessions ? (
                    <>
                      {serverHasMore ? (
                        <span
                          className={styles.sessionListToggleDivider}
                          aria-hidden
                        />
                      ) : null}
                      <button
                        type="button"
                        className={styles.sessionListToggleButton}
                        onClick={() => setShowAllSessions(false)}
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
    </div>
  );
}

interface AgentRowProps {
  agent: OctopAgent;
  onSelect: () => void;
  onNewChat?: () => void;
  onHide?: () => void;
  onUnhide?: () => void;
  pinned?: boolean;
  onTogglePin?: () => void;
  onEdit?: () => void;
  /** Opens the expert-details drawer; absent when the viewer cannot see it. */
  onOpenProfile?: () => void;
  onOpenUnread: () => void;
}

function InactiveAgentRow({
  agent,
  onSelect,
  onNewChat,
  onHide,
  onUnhide,
  pinned = false,
  onTogglePin,
  onEdit,
  onOpenProfile,
  onOpenUnread,
}: AgentRowProps) {
  const { t } = useTranslation();
  const accent = agent.color || "#6366f1";
  const profileLabel = t(
    isTeamAgent(agent)
      ? "chat.agentProfile.openTeam"
      : "chat.agentProfile.open",
  );

  return (
    <div
      className={styles.agentRow}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <SharedExpertHint agent={agent}>
        <ManagedAvatarMark runner={managedRunnerId(agent)}>
          <ExpertProfileAvatar
            className={styles.agentRowAvatar}
            style={
              {
                color: accent,
                "--agent-accent": accent,
              } as CSSProperties
            }
            label={profileLabel}
            onOpen={onOpenProfile}
          >
            <ExpertIcon
              iconUrl={agent.icon_url}
              iconName={agent.icon_name}
              size={agent.icon_url?.trim() ? 26 : 14}
            />
          </ExpertProfileAvatar>
        </ManagedAvatarMark>
      </SharedExpertHint>
      <div className={styles.agentRowInfo}>
        <div className={styles.agentRowNameRow}>
          <div className={styles.agentNameCluster}>
            <ExpertNameLabel
              name={agent.name}
              className={styles.agentRowName}
            />
            <ExpertPinMark pinned={pinned} />
            <TeamChatBadge agent={agent} compact />
            <RemoteExpertHint agent={agent} compact />
          </div>
          <AgentUnreadBadge
            count={agent.unread_count ?? 0}
            onOpen={onOpenUnread}
          />
          {onNewChat && onTogglePin ? (
            <ExpertNavActions
              variant="classic"
              pinned={pinned}
              onTogglePin={onTogglePin}
              onNewChat={onNewChat}
              onHide={onHide}
              onUnhide={onUnhide}
              onEdit={onEdit}
              editingTeam={isTeamAgent(agent)}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface SessionListProps {
  agents: OctopAgent[];
  /**
   * Experts the user owns that are not chat-ready (stopped, failed, still
   * starting). The rail lists only agents that can chat, so without this count
   * "no agents here" cannot tell "you have none" from "none are running".
   */
  unreadyExperts?: number;
  sessions: Session[];
  activeId: string | null;
  activeAgentId: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onFetchAllSessions: () => void;
  onSelect: (sessionId: string, agentId: string) => void;
  onAgentSelect: (agentId: string) => void;
  onNewChat: (agentId: string) => void;
  /**
   * Open the right-hand expert-details drawer for an expert. Shared experts
   * without ownership are skipped; the avatar stays decorative for them.
   */
  onOpenProfile?: (agentId: string) => void;
  onDelete: (id: string) => void | Promise<boolean | null | void>;
  onRename: (id: string, name: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onFork: (id: string, agentId?: string | null) => void;
  activeForkDisabled?: boolean;
  activeForkDisabledHint?: string;
  /** Compact padding for the minimal-layout records pane (no own rail chrome). */
  embedded?: boolean;
}

export default function SessionList({
  agents,
  unreadyExperts = 0,
  sessions,
  activeId,
  activeAgentId,
  hasMore,
  loadingMore,
  onLoadMore,
  onFetchAllSessions,
  onSelect,
  onAgentSelect,
  onNewChat,
  onOpenProfile,
  onDelete,
  onRename,
  onPin,
  onFork,
  activeForkDisabled,
  activeForkDisabledHint,
  embedded = false,
}: SessionListProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const liveWorkingIds = useSessionWorkIds();
  const tz = useServerTimezone();
  const nowMs = useMinuteTick();
  const [searchQuery, setSearchQuery] = useState("");
  const [showingHidden, setShowingHidden] = useState(false);
  const [editAgent, setEditAgent] = useState<OctopAgent | null>(null);
  /**
   * Rows the flat "recent" section currently shows. "查看更多" grows it by one
   * preview batch; "收起" brings it back to {@link RECENT_PREVIEW_COUNT}.
   */
  const [recentVisibleCount, setRecentVisibleCount] =
    useState(RECENT_PREVIEW_COUNT);
  /** Section bodies can be collapsed; both start open. */
  const [recentSectionOpen, setRecentSectionOpen] = useState(true);
  const [groupSectionOpen, setGroupSectionOpen] = useState(true);
  /** Experts whose folder is expanded (folders start collapsed). */
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    () => new Set(),
  );
  /** Expert the user last toggled; its card carries the selected tint. */
  const [focusedGroupId, setFocusedGroupId] = useState<string | null>(null);
  // Opening a conversation (or switching expert) hands the tint back to it.
  useEffect(() => {
    setFocusedGroupId(null);
  }, [activeAgentId, activeId]);
  const { filterVisible, pickHidden, hide, unhide, canHide } =
    useHiddenSharedExperts();
  const { pinnedIds, isPinned, togglePin } = usePinnedExperts();

  const hiddenAgents = useMemo(
    () => sortExpertsByPin(pickHidden(agents), pinnedIds, "recent"),
    [agents, pickHidden, pinnedIds],
  );
  const sortedAgents = useMemo(
    () => sortExpertsByPin(filterVisible(agents), pinnedIds, "recent"),
    [agents, filterVisible, pinnedIds],
  );
  const searching = searchQuery.trim().length > 0;
  const fetchAllRequestedRef = useRef(false);
  useEffect(() => {
    if (!searching) {
      fetchAllRequestedRef.current = false;
      return;
    }
    if (fetchAllRequestedRef.current) return;
    fetchAllRequestedRef.current = true;
    onFetchAllSessions();
  }, [onFetchAllSessions, searching]);

  const catalog = useExpertSessionCatalog(sortedAgents, {
    limit: searching ? SEARCH_THREAD_LIMIT : CATALOG_THREAD_LIMIT,
  });
  const sessionsFor = useCallback(
    (agentId: string): Session[] => {
      // The open expert's store carries live turn state; other experts come
      // from the catalog. Hosts without a live store fall back to the catalog.
      if (agentId === activeAgentId && sessions.length > 0) return sessions;
      return catalog.byAgent[agentId] ?? [];
    },
    [activeAgentId, catalog.byAgent, sessions],
  );
  const listedAgents = useMemo(() => {
    if (!searching) return sortedAgents;
    return sortedAgents.filter((agent) =>
      expertVisibleInNavSearch(
        agent.name,
        sessionsFor(agent.agent_id).map((session) => session.name),
        searchQuery,
      ),
    );
  }, [searchQuery, searching, sessionsFor, sortedAgents]);

  /** Newest conversations across every expert, for the flat "recent" section. */
  const recentSessions = useMemo(() => {
    const rows: Array<{ agent: OctopAgent; session: Session }> = [];
    for (const agent of sortedAgents) {
      for (const session of sessionsFor(agent.agent_id)) {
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
  }, [searchQuery, searching, sessionsFor, sortedAgents]);
  // The open conversation is always visible in "最近对话" — the same guarantee
  // its expert folder gives it. A just-created thread (last_active still 0) can
  // sort to the end or miss the preview until the turn settles.
  const activeRecent =
    activeAgentId && activeId
      ? recentSessions.find(
          (row) =>
            row.agent.agent_id === activeAgentId && row.session.id === activeId,
        )
      : undefined;
  const recentLimit = searching
    ? recentSessions.length
    : Math.min(recentVisibleCount, recentSessions.length);
  const recentBase = recentSessions.slice(0, recentLimit);
  const recentVisible =
    activeRecent && !recentBase.includes(activeRecent)
      ? [activeRecent, ...recentBase].slice(0, recentLimit)
      : recentBase;
  // Counting from the preview (not from the rows on screen) keeps the footer
  // alive after expanding, so "收起" never disappears.
  const recentHidden = searching
    ? 0
    : Math.max(0, recentSessions.length - recentVisible.length);
  const recentExpanded =
    !searching && recentVisibleCount > RECENT_PREVIEW_COUNT;
  const recentServerHasMore = hasMore && !searching;
  const showRecentToggle =
    !searching && (recentHidden > 0 || recentServerHasMore || recentExpanded);
  const recentMorePending =
    recentHidden === 0 && recentServerHasMore && loadingMore;
  // Keep the rows available while the disclosure folds so the exit animation
  // has content to clip; the toggle only controls the wrapper's open state.
  const listedHiddenAgents = useMemo(() => {
    const shown = new Set(listedAgents.map((agent) => agent.agent_id));
    return hiddenAgents.filter((agent) => {
      if (shown.has(agent.agent_id)) return false;
      if (!searching) return true;
      return matchesNavQuery(agent.name, searchQuery);
    });
  }, [hiddenAgents, listedAgents, searchQuery, searching]);

  const deleteOther = useCallback(
    async (agentId: string, id: string) => {
      const deleted = await deleteConversation(agentId, id, t);
      if (deleted !== true) return deleted;
      catalog.patch(agentId, (prev) =>
        prev.filter((session) => session.id !== id),
      );
      return true;
    },
    [catalog, t],
  );
  const renameOther = useCallback(
    (agentId: string, id: string, name: string) => {
      const next = formatThreadTitle(name) || name.trim();
      if (!next) return;
      void octopThreadsApi.rename(agentId, id, next).catch(() => {});
      catalog.patch(agentId, (prev) =>
        prev.map((session) =>
          session.id === id ? { ...session, name: next } : session,
        ),
      );
    },
    [catalog],
  );
  const pinOther = useCallback(
    (agentId: string, id: string, pinned: boolean) => {
      void octopThreadsApi.patch(agentId, id, { pinned }).catch(() => {});
      catalog.patch(agentId, (prev) =>
        prev.map((session) =>
          session.id === id ? { ...session, pinned } : session,
        ),
      );
    },
    [catalog],
  );
  const contributeSession = useCallback(
    (agentId: string, id: string, contributed: boolean) => {
      void saveSessionShared(
        agentId,
        id,
        contributed,
        () => {
          catalog.patch(agentId, (prev) =>
            prev.map((session) =>
              session.id === id ? { ...session, contributed } : session,
            ),
          );
        },
        t("chat.shareFailed", "没能改共享状态，请再试一次"),
      );
    },
    [catalog, t],
  );

  const timeLabelFor = useCallback(
    (session: Session) =>
      formatSessionTime(
        sessionTimeLabel(session.updatedAt, tz, new Date(nowMs)),
        t,
      ),
    [nowMs, t, tz],
  );

  /**
   * Per-session menu handlers. The open expert writes through the chat page so
   * its live store updates; other experts go straight to the API. The catalog
   * is patched either way so the grouped rail stays in sync.
   */
  const sessionActions = (agent: OctopAgent) => {
    const isOpenAgent = agent.agent_id === activeAgentId;
    return {
      onDelete: (id: string) => {
        if (!isOpenAgent) return deleteOther(agent.agent_id, id);
        const result = onDelete(id);
        void Promise.resolve(result).then((ok) => {
          if (ok === false) return;
          catalog.patch(agent.agent_id, (prev) =>
            prev.filter((session) => session.id !== id),
          );
        });
        return result;
      },
      onRename: (id: string, name: string) => {
        if (!isOpenAgent) {
          renameOther(agent.agent_id, id, name);
          return;
        }
        const next = formatThreadTitle(name) || name.trim();
        if (!next) return;
        onRename(id, next);
        catalog.patch(agent.agent_id, (prev) =>
          prev.map((session) =>
            session.id === id ? { ...session, name: next } : session,
          ),
        );
      },
      onPin: (id: string, pinned: boolean) => {
        if (!isOpenAgent) {
          pinOther(agent.agent_id, id, pinned);
          return;
        }
        onPin(id, pinned);
        catalog.patch(agent.agent_id, (prev) =>
          prev.map((session) =>
            session.id === id ? { ...session, pinned } : session,
          ),
        );
      },
      onContribute: (id: string, contributed: boolean) =>
        contributeSession(agent.agent_id, id, contributed),
    };
  };

  const renderRecentRow = (agent: OctopAgent, session: Session) => {
    const isActive =
      agent.agent_id === activeAgentId && activeId === session.id;
    const actions = sessionActions(agent);
    return (
      <SessionItem
        key={`recent-${agent.agent_id}-${session.id}`}
        session={session}
        isActive={isActive}
        timeLabel={
          timeLabelFor(session) ||
          (isActive ? t("chat.sessionTime.now", "刚刚") : "")
        }
        workStatus={resolveSessionWorkStatus(session, liveWorkingIds)}
        onSelect={(id) => onSelect(id, agent.agent_id)}
        onDelete={actions.onDelete}
        onRename={actions.onRename}
        onPin={actions.onPin}
        onContribute={actions.onContribute}
        shareable={Boolean(agent.is_shared)}
        onFork={(id) => onFork(id, agent.agent_id)}
        forkDisabled={isActive ? activeForkDisabled : undefined}
        forkDisabledHint={isActive ? activeForkDisabledHint : undefined}
      />
    );
  };

  const toggleAgentGroup = (agentId: string, open: boolean) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (open) next.add(agentId);
      else next.delete(agentId);
      return next;
    });
    // Selecting a folder moves the tinted card, even when it collapses.
    setFocusedGroupId(agentId);
  };

  /** Every listed expert's folder is collapsed, so the header action expands. */
  const allGroupsCollapsed =
    listedAgents.length > 0 &&
    listedAgents.every((agent) => !expandedGroups.has(agent.agent_id));

  const toggleAllGroups = () => {
    // Expanding every folder is useless while the section itself is folded.
    if (allGroupsCollapsed) setGroupSectionOpen(true);
    setExpandedGroups(
      allGroupsCollapsed
        ? new Set(listedAgents.map((agent) => agent.agent_id))
        : new Set(),
    );
    setFocusedGroupId(null);
  };

  const highlightedAgentId = focusedGroupId ?? activeAgentId;

  const renderAgentGroup = (agent: OctopAgent) => {
    const isOpenAgent = agent.agent_id === activeAgentId;
    const actions = sessionActions(agent);
    return (
      <ActiveAgentCard
        key={agent.agent_id}
        agent={agent}
        sessions={sessionsFor(agent.agent_id)}
        activeId={activeId}
        searchQuery={searching ? searchQuery : ""}
        hasMore={isOpenAgent ? hasMore : false}
        loadingMore={isOpenAgent ? loadingMore : false}
        onLoadMore={isOpenAgent ? onLoadMore : () => undefined}
        onFetchAllSessions={() => undefined}
        onSelect={onSelect}
        onNewChat={onNewChat}
        onDelete={actions.onDelete}
        onRename={actions.onRename}
        onPin={actions.onPin}
        onContribute={actions.onContribute}
        onFork={onFork}
        activeForkDisabled={activeForkDisabled}
        activeForkDisabledHint={activeForkDisabledHint}
        onHide={canHide(agent) ? () => hide(agent.agent_id) : undefined}
        pinned={isPinned(agent.agent_id)}
        onTogglePin={() => togglePin(agent.agent_id)}
        onEdit={
          canEditExpertFromChat(agent) ? () => setEditAgent(agent) : undefined
        }
        onOpenProfile={
          onOpenProfile ? () => onOpenProfile(agent.agent_id) : undefined
        }
        liveWorkingIds={liveWorkingIds}
        isActiveGroup={agent.agent_id === highlightedAgentId}
        expanded={expandedGroups.has(agent.agent_id)}
        onToggleExpand={(open) => toggleAgentGroup(agent.agent_id, open)}
      />
    );
  };

  const renderHiddenRow = (agent: OctopAgent) => (
    <InactiveAgentRow
      key={`hidden-${agent.agent_id}`}
      agent={agent}
      onSelect={() => onAgentSelect(agent.agent_id)}
      onNewChat={() => onNewChat(agent.agent_id)}
      onUnhide={() => unhide(agent.agent_id)}
      pinned={isPinned(agent.agent_id)}
      onTogglePin={() => togglePin(agent.agent_id)}
      onEdit={
        canEditExpertFromChat(agent) ? () => setEditAgent(agent) : undefined
      }
      onOpenProfile={
        onOpenProfile ? () => onOpenProfile(agent.agent_id) : undefined
      }
      onOpenUnread={() => {
        void openAgentUnread(
          agent.agent_id,
          sessionsFor(agent.agent_id),
          onSelect,
        );
      }}
    />
  );

  const noVisibleAgents =
    sortedAgents.length === 0 && hiddenAgents.length === 0;

  return (
    <div
      className={cx(styles.sessionList, embedded && styles.sessionListEmbedded)}
    >
      <ChatEditExpertDrawer
        agent={editAgent}
        onClose={() => setEditAgent(null)}
      />
      {agents.length > 0 ? (
        <div className={styles.sessionHeaderRow}>
          <div className={styles.sessionSearchWrap} data-octop-no-drag>
            <SearchField
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t("chat.searchSessions", "搜索会话")}
            />
          </div>
        </div>
      ) : null}

      <div className={styles.sessionItems}>
        {noVisibleAgents && !searching ? (
          unreadyExperts > 0 ? (
            <div className={styles.sessionEmptyAgents}>
              <p className={styles.sessionEmptyAgentsTitle}>
                {t("chat.noAgentsTitle")}
              </p>
              <p className={styles.sessionEmptyAgentsText}>
                {t("chat.noChattableAgentsHint")}
              </p>
              <button
                type="button"
                className={styles.sessionEmptyAgentsLink}
                onClick={() => navigate("/experts")}
              >
                {t("chat.goToExperts")}
              </button>
            </div>
          ) : (
            <div className={styles.sessionEmptyAgents}>
              <p className={styles.sessionEmptyAgentsTitle}>
                {t("chat.noAgentsTitle")}
              </p>
              <p className={styles.sessionEmptyAgentsText}>
                {t("chat.noAgentsHint")}
              </p>
              <button
                type="button"
                className={styles.sessionEmptyAgentsLink}
                onClick={() => navigate("/experts")}
              >
                {t("chat.goToExperts")}
              </button>
            </div>
          )
        ) : (
          <>
            {recentSessions.length > 0 ? (
              <section className={styles.navSection}>
                <ChatNavSectionHeader
                  title={t("chat.recentChats", "最近对话")}
                  open={recentSectionOpen}
                  onToggle={() => setRecentSectionOpen((open) => !open)}
                />
                <ChatNavSectionBody open={recentSectionOpen}>
                  {recentVisible.map(({ agent, session }) =>
                    renderRecentRow(agent, session),
                  )}
                  {showRecentToggle ? (
                    <div className={styles.sessionListToggleRow}>
                      {recentHidden > 0 || recentServerHasMore ? (
                        <button
                          type="button"
                          className={styles.sessionListToggleButton}
                          disabled={recentMorePending}
                          onClick={() => {
                            // Reveal the next local batch first; only page the
                            // server once every loaded row is on screen, so the
                            // remaining count keeps counting down.
                            if (recentHidden > 0) {
                              setRecentVisibleCount(
                                (count) =>
                                  Math.max(count, RECENT_PREVIEW_COUNT) +
                                  RECENT_PREVIEW_COUNT,
                              );
                              return;
                            }
                            onLoadMore();
                          }}
                        >
                          {recentMorePending
                            ? t("common.loading")
                            : recentHidden > 0
                            ? `${t(
                                "chat.viewMore",
                                "查看更多",
                              )} (${recentHidden})`
                            : t("chat.viewMore", "查看更多")}
                        </button>
                      ) : null}
                      {recentExpanded ? (
                        <>
                          {recentHidden > 0 || recentServerHasMore ? (
                            <span
                              className={styles.sessionListToggleDivider}
                              aria-hidden
                            />
                          ) : null}
                          <button
                            type="button"
                            className={styles.sessionListToggleButton}
                            onClick={() =>
                              setRecentVisibleCount(RECENT_PREVIEW_COUNT)
                            }
                          >
                            {t("chat.collapse", "收起")}
                          </button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </ChatNavSectionBody>
              </section>
            ) : null}

            {searching && listedAgents.length === 0 ? (
              <div className={styles.agentCardSessionsEmpty}>
                {catalog.loading
                  ? t("common.loading")
                  : t("chat.noSearchResults", "没有匹配的会话")}
              </div>
            ) : null}

            {listedAgents.length > 0 ? (
              <section className={styles.navSection}>
                <ChatNavSectionHeader
                  title={t("chat.expertGroups", "专家分组")}
                  open={groupSectionOpen}
                  onToggle={() => setGroupSectionOpen((open) => !open)}
                  actions={
                    <Tooltip
                      title={
                        allGroupsCollapsed
                          ? t("chat.expandAllGroups", "展开所有分组")
                          : t("chat.collapseAllGroups", "折叠所有分组")
                      }
                      mouseEnterDelay={0.35}
                    >
                      <span>
                        <ChatNavSectionAction
                          label={
                            allGroupsCollapsed
                              ? t("chat.expandAllGroups", "展开所有分组")
                              : t("chat.collapseAllGroups", "折叠所有分组")
                          }
                          onClick={toggleAllGroups}
                        >
                          {allGroupsCollapsed ? (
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
                  {listedAgents.map((agent) => renderAgentGroup(agent))}
                </ChatNavSectionBody>
              </section>
            ) : null}

            {hiddenAgents.length > 0 ? (
              <>
                <HiddenExpertsToggle
                  expanded={showingHidden}
                  count={hiddenAgents.length}
                  onToggle={() => setShowingHidden((open) => !open)}
                />
                <SmoothCollapse open={showingHidden}>
                  {listedHiddenAgents.map((agent) => renderHiddenRow(agent))}
                </SmoothCollapse>
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
