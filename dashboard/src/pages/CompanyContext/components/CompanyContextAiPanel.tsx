import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button, Popover, Spin, Tooltip } from "antd";
import {
  Bot,
  ChevronDown,
  FolderTree,
  History,
  MessageSquarePlus,
  PanelRightClose,
  Sparkles,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import cx from "classnames";

import AgentSelector from "../../../components/AgentSelector";
import RailEdgeControl from "../../../components/RailEdgeControl";
import SearchField from "../../../components/SearchField";
import { useAgent } from "../../../context/AgentContext";
import { useAgentThreadChat } from "../../../hooks/useAgentThreadChat";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { useMinuteTick } from "../../../hooks/useMinuteTick";
import { useResizablePanel } from "../../../hooks/useResizablePanel";
import { useServerTimezone } from "../../../hooks/useServerTimezone";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import { apiErrorMessage } from "../../../utils/apiError";
import { message } from "../../../utils/antdMessage";
import { isTeamAgent } from "../../../utils/teamAgent";
import {
  formatSessionTime,
  sessionTimeLabel,
} from "../../../utils/sessionTime";
import ChatInput, {
  type ChatInputHandle,
} from "../../Chat/components/ChatInput";
import ExpertAgentAvatar from "../../Chat/components/ExpertAgentAvatar";
import MessageList from "../../Chat/components/MessageList";
import { SessionItem } from "../../Chat/components/SessionList";
import { sortSessions, toSession } from "../../Chat/hooks/useSessions";
import type { ChatAttachment } from "../../Chat/hooks/useChat";
import chatStyles from "../../Chat/index.module.less";
import styles from "./CompanyContextAiPanel.module.less";

const AI_AGENT_KEY = "octop:company-context:ai-agent";
const AI_THREAD_KEY = "octop:company-context:ai-thread";
const AI_WIDTH_KEY = "octop:company-context:ai-width";
const TREE_OPEN_KEY = "octop:company-context:tree-open";
const AI_PANEL_MIN_WIDTH = 320;
const AI_PANEL_MAX_WIDTH = 760;
const AI_PANEL_DEFAULT_WIDTH = 420;
/**
 * Docked explorer slot: 8px inset + the 236px pane + its 10px right margin
 * from `CompanyContextFileTree.module.less`. The panel widens by exactly this
 * much so opening the tree never squeezes the chat column.
 */
const TREE_SLOT_WIDTH = 254;

function readStoredAgentId(): string | null {
  try {
    return localStorage.getItem(AI_AGENT_KEY);
  } catch {
    return null;
  }
}

function storeAgentId(agentId: string) {
  try {
    localStorage.setItem(AI_AGENT_KEY, agentId);
  } catch {
    /* 隐私模式等写不进去时，这次对话仍然可用 */
  }
}

interface CompanyContextAiPanelProps {
  onCollapse: () => void;
  /** AI 完成一轮后通知页面重新读取企业上下文文件。 */
  onContextChanged: (agentId: string) => void;
  /** Tell the page which expert's workspace it should sync. */
  onAgentChange?: (agentId: string | null) => void;
  /** Folded into the page edge; the panel stays mounted to keep its draft. */
  collapsed?: boolean;
  /** 文件树：和企业上下文页面共享同一份文件与选中项。 */
  fileTree?: ReactNode;
}

function readTreeOpen(): boolean {
  try {
    return localStorage.getItem(TREE_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * 企业上下文页专用的 AI 帮写面板。
 *
 * 对话主体复用项目现有的 MessageList（消息流）和 ChatInput（附件上传、草稿、
 * 停止和新建会话）。面板边缘复用侧边栏同款 RailEdgeControl +
 * useResizablePanel：拖动分隔线调整宽度，中间的折叠按钮与侧栏一致。
 * 选中的专家本身带有 company_context_read/write/delete 工具，企业上下文的
 * 增删改查由专家在对话里完成。
 */
export default function CompanyContextAiPanel({
  onCollapse,
  onContextChanged,
  onAgentChange,
  collapsed = false,
  fileTree,
}: CompanyContextAiPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { agents, activeAgentId, loading } = useAgent();
  const [agentId, setAgentId] = useState<string | null>(readStoredAgentId);
  const [treeOpen, setTreeOpen] = useState(readTreeOpen);
  const treeVisible = treeOpen && Boolean(fileTree);
  /**
   * Extra width the panel needs while the file tree is docked inside it. The
   * tree is a column of the panel (not the page), so the panel grows instead of
   * shrinking the chat. Mobile stacks the tree above the chat, no extra width.
   */
  const treeExtraWidth = treeVisible && !isMobile ? TREE_SLOT_WIDTH : 0;
  const treeExtraWidthRef = useRef(treeExtraWidth);
  treeExtraWidthRef.current = treeExtraWidth;
  // The writer always talks to one expert; team hosts are not selectable here.
  const experts = useMemo(
    () => agents.filter((agent) => !isTeamAgent(agent)),
    [agents],
  );
  const activeAgent =
    experts.find((agent) => agent.agent_id === agentId) ?? null;
  const composerRef = useRef<ChatInputHandle | null>(null);
  const wasStreamingRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  /**
   * Start at width 0 for one frame so the first open animates out from the
   * edge instead of popping to its stored width.
   */
  const [revealed, setRevealed] = useState(false);
  const folded = collapsed || !revealed;
  const tz = useServerTimezone();
  const nowMs = useMinuteTick();

  const resolveMaxWidth = useCallback(
    () =>
      Math.max(
        AI_PANEL_MIN_WIDTH,
        Math.min(AI_PANEL_MAX_WIDTH, window.innerWidth - 360 - treeExtraWidth),
      ),
    [treeExtraWidth],
  );
  const {
    size: panelWidth,
    isResizing,
    startResize,
    handleProps: resizeHandleProps,
  } = useResizablePanel({
    min: AI_PANEL_MIN_WIDTH,
    max: resolveMaxWidth,
    defaultSize: AI_PANEL_DEFAULT_WIDTH,
    storageKey: AI_WIDTH_KEY,
    invert: true,
    targetRef: panelRef,
    applySize: (element, width) => {
      const total = width + treeExtraWidthRef.current;
      element.style.width = `${total}px`;
      element.style.minWidth = `${total}px`;
    },
  });

  const totalPanelWidth = panelWidth + treeExtraWidth;

  const toggleTree = useCallback(() => {
    setTreeOpen((current) => {
      const next = !current;
      try {
        localStorage.setItem(TREE_OPEN_KEY, next ? "1" : "0");
      } catch {
        /* 隐私模式等写不进去时，只影响下次打开 */
      }
      return next;
    });
  }, []);

  const handleResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (isMobile) return;
      startResize(event);
    },
    [isMobile, startResize],
  );

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setRevealed(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const element = panelRef.current;
    if (!element) return;
    if (folded) element.setAttribute("inert", "");
    else element.removeAttribute("inert");
  }, [folded]);

  useEffect(() => {
    onAgentChange?.(agentId);
  }, [agentId, onAgentChange]);

  useEffect(() => {
    if (agentId && experts.some((agent) => agent.agent_id === agentId)) return;
    if (!experts.length) {
      setAgentId(null);
      return;
    }
    const fromGlobal =
      activeAgentId && experts.some((agent) => agent.agent_id === activeAgentId)
        ? activeAgentId
        : null;
    const next = fromGlobal ?? experts[0].agent_id;
    setAgentId(next);
    storeAgentId(next);
  }, [agentId, experts, activeAgentId]);

  const chooseAgent = useCallback((nextAgentId: string) => {
    setAgentId(nextAgentId);
    setHistoryQuery("");
    storeAgentId(nextAgentId);
  }, []);

  const {
    threadId,
    threads,
    booting,
    bootError,
    messages,
    isStreaming,
    send,
    cancelStream,
    startNewThread,
    selectThread,
    refreshThreads,
    reload,
  } = useAgentThreadChat(agentId, {
    pinKey: AI_THREAD_KEY,
    surface: "company_context",
  });

  // Tool calls may finish just before the stream closes; refresh once the turn
  // is complete so newly written/deleted tabs show up without a page reload.
  useEffect(() => {
    if (wasStreamingRef.current && !isStreaming && agentId) {
      onContextChanged(agentId);
      // Titles are generated server-side; refresh the isolated history list.
      void refreshThreads();
    }
    wasStreamingRef.current = isStreaming;
  }, [agentId, isStreaming, onContextChanged, refreshThreads]);

  const handleSend = useCallback(
    (text: string, attachments?: ChatAttachment[]) => {
      send(text, attachments);
    },
    [send],
  );

  const handleNewChat = useCallback(() => {
    setHistoryOpen(false);
    setHistoryQuery("");
    void startNewThread();
  }, [startNewThread]);

  const handleSelectThread = useCallback(
    (id: string) => {
      setHistoryOpen(false);
      setHistoryQuery("");
      void selectThread(id);
    },
    [selectThread],
  );

  const handleDeleteThread = useCallback(
    async (id: string) => {
      if (!agentId) return;
      try {
        await octopThreadsApi.delete(agentId, id);
        await refreshThreads();
        if (id === threadId) reload();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : t("companyContext.ai.historyActionFailed", "操作失败"),
        );
      }
    },
    [agentId, refreshThreads, reload, t, threadId],
  );

  const handleRenameThread = useCallback(
    async (id: string, name: string) => {
      if (!agentId) return;
      try {
        await octopThreadsApi.rename(agentId, id, name);
        await refreshThreads();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : t("companyContext.ai.historyActionFailed", "操作失败"),
        );
      }
    },
    [agentId, refreshThreads, t],
  );

  const handlePinThread = useCallback(
    async (id: string, pinned: boolean) => {
      if (!agentId) return;
      try {
        await octopThreadsApi.patch(agentId, id, { pinned });
        await refreshThreads();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : t("companyContext.ai.historyActionFailed", "操作失败"),
        );
      }
    },
    [agentId, refreshThreads, t],
  );

  const historySessions = useMemo(() => {
    const rows = threads.filter(
      (row) =>
        Boolean(row.has_messages) ||
        Boolean(row.title) ||
        Boolean(row.turn_active) ||
        row.thread_id === threadId,
    );
    return sortSessions(rows.map(toSession));
  }, [threads, threadId]);

  const visibleHistorySessions = useMemo(() => {
    const query = historyQuery.trim().toLowerCase();
    if (!query) return historySessions;
    return historySessions.filter((session) =>
      session.name.toLowerCase().includes(query),
    );
  }, [historySessions, historyQuery]);

  const timeLabelFor = useCallback(
    (updatedAt: string | null) =>
      formatSessionTime(sessionTimeLabel(updatedAt, tz, new Date(nowMs)), t),
    [nowMs, t, tz],
  );

  const quickPrompts = useMemo(
    () => [
      {
        key: "create",
        label: t("companyContext.ai.quickCreate", "新建一个上下文"),
        text: t(
          "companyContext.ai.promptCreate",
          "请帮我新建一个企业上下文 tab，标题是：\n",
        ),
      },
      {
        key: "profile",
        label: t("companyContext.ai.quickProfile", "完善企业画像"),
        text: t(
          "companyContext.ai.promptProfile",
          "请帮我完善「企业画像」，覆盖企业名称、所属行业、发展阶段、企业规模、所在地区、目标客户、一句话定位和差异化优势：\n",
        ),
      },
      {
        key: "strategy",
        label: t("companyContext.ai.quickStrategy", "整理战略与目标"),
        text: t(
          "companyContext.ai.promptStrategy",
          "请根据下面的信息整理「企业战略」和「经营目标」两个 tab：\n",
        ),
      },
      {
        key: "upload",
        label: t("companyContext.ai.quickUpload", "导入资料"),
        text: t(
          "companyContext.ai.promptUpload",
          "请读取我刚上传的文件，把其中的企业信息整理进对应的企业上下文 tab；没有合适的 tab 就新建一个。",
        ),
      },
    ],
    [t],
  );

  const header = (
    <div className={styles.panelHeader}>
      <Tooltip
        title={t("companyContext.ai.collapse", "收起 AI 帮写")}
        mouseEnterDelay={0.3}
      >
        <Button
          size="small"
          type="text"
          className={styles.collapseButton}
          aria-label={t("companyContext.ai.collapse", "收起 AI 帮写")}
          icon={
            isMobile ? <ChevronDown size={15} /> : <PanelRightClose size={15} />
          }
          onClick={onCollapse}
        />
      </Tooltip>
      <span className={styles.title}>
        <Sparkles size={14} className={styles.titleIcon} />
        <span className={styles.titleText}>
          {t("companyContext.ai.title", "AI 帮写")}
        </span>
        <span className={styles.titleHint}>
          {t("companyContext.ai.subtitle", "企业上下文")}
        </span>
      </span>
      <span className={styles.headerActions}>
        {fileTree ? (
          <Tooltip
            title={
              treeOpen
                ? t("companyContext.ai.hideFiles", "收起文件树")
                : t("companyContext.ai.showFiles", "显示文件树")
            }
          >
            <Button
              size="small"
              type="text"
              className={`${styles.headerButton}${
                treeOpen ? ` ${styles.headerButtonActive}` : ""
              }`}
              aria-label={
                treeOpen
                  ? t("companyContext.ai.hideFiles", "收起文件树")
                  : t("companyContext.ai.showFiles", "显示文件树")
              }
              aria-expanded={treeOpen}
              icon={<FolderTree size={14} />}
              onClick={toggleTree}
            />
          </Tooltip>
        ) : null}
        {activeAgent ? (
          <>
            <Popover
              trigger="click"
              placement="bottomRight"
              arrow={false}
              open={historyOpen}
              onOpenChange={(open) => {
                setHistoryOpen(open);
                if (open) void refreshThreads();
                else setHistoryQuery("");
              }}
              overlayClassName={styles.historyPopover}
              content={
                <div className={styles.historyPanel}>
                  <div className={styles.historyHeader}>
                    <span className={styles.historyTitle}>
                      {t("companyContext.ai.history", "历史对话")}
                    </span>
                    <Button
                      size="small"
                      type="primary"
                      icon={<MessageSquarePlus size={14} />}
                      onClick={handleNewChat}
                    >
                      {t("companyContext.ai.newChat", "新建对话")}
                    </Button>
                  </div>
                  {historySessions.length > 0 ? (
                    <div className={styles.historySearch}>
                      <SearchField
                        size="sm"
                        clearable
                        value={historyQuery}
                        onChange={setHistoryQuery}
                        placeholder={t(
                          "companyContext.ai.historySearch",
                          "搜索历史对话",
                        )}
                      />
                    </div>
                  ) : null}
                  <div className={styles.historyList}>
                    {visibleHistorySessions.length === 0 ? (
                      <div className={styles.historyEmpty}>
                        {historySessions.length === 0
                          ? t(
                              "companyContext.ai.historyEmpty",
                              "还没有历史对话",
                            )
                          : t(
                              "companyContext.ai.historyNoMatch",
                              "没有匹配的对话",
                            )}
                      </div>
                    ) : (
                      visibleHistorySessions.map((session) => (
                        <SessionItem
                          key={session.id}
                          session={session}
                          isActive={session.id === threadId}
                          timeLabel={timeLabelFor(session.updatedAt)}
                          onSelect={handleSelectThread}
                          onDelete={handleDeleteThread}
                          onRename={handleRenameThread}
                          onPin={handlePinThread}
                          onFork={() => undefined}
                          onContribute={() => undefined}
                          shareable={false}
                          forkDisabled
                          forkDisabledHint={t(
                            "companyContext.ai.forkDisabled",
                            "AI 帮写的对话暂不支持分叉",
                          )}
                        />
                      ))
                    )}
                  </div>
                </div>
              }
            >
              <Tooltip title={t("companyContext.ai.history", "历史对话")}>
                <Button
                  size="small"
                  type="text"
                  aria-label={t("companyContext.ai.history", "历史对话")}
                  aria-expanded={historyOpen}
                  icon={<History size={14} />}
                />
              </Tooltip>
            </Popover>
            <Tooltip title={t("companyContext.ai.newChat", "新建对话")}>
              <Button
                size="small"
                type="text"
                aria-label={t("companyContext.ai.newChat", "新建对话")}
                icon={<MessageSquarePlus size={14} />}
                onClick={handleNewChat}
              />
            </Tooltip>
          </>
        ) : null}
      </span>
    </div>
  );

  const body = !activeAgent ? (
    <div className={styles.gate}>
      {loading ? (
        <Spin size="small" />
      ) : (
        <>
          <Bot size={30} color="var(--fn-text-quaternary, #9ca3af)" />
          <div className={styles.gateTitle}>
            {t("companyContext.ai.noAgentTitle", "请先选择一个专家")}
          </div>
          <div className={styles.gateDesc}>
            {t(
              "companyContext.ai.noAgentDesc",
              "AI 帮写会复用所选专家的对话能力，由它来读写企业上下文文件。",
            )}
          </div>
          <div className={styles.gatePicker}>
            <AgentSelector
              variant="select"
              showLabel={false}
              includeShared
              value={agentId}
              onChange={chooseAgent}
            />
          </div>
          <Button type="primary" onClick={() => navigate("/experts")}>
            {t("companyContext.ai.goCreateAgent", "去创建专家")}
          </Button>
        </>
      )}
    </div>
  ) : (
    <div className={styles.panel}>
      <div className={styles.agentRow}>
        <span className={styles.agentLabel}>
          {t("companyContext.ai.expertLabel", "使用的专家")}
        </span>
        <AgentSelector
          variant="select"
          showLabel={false}
          includeShared
          value={agentId}
          onChange={chooseAgent}
        />
      </div>

      <div className={cx(styles.messages, chatStyles.messageListWrapper)}>
        {booting ? (
          <div className={styles.messagesLoading}>
            <Spin size="small" />
          </div>
        ) : bootError ? (
          <div className={styles.messagesError}>
            {apiErrorMessage(new Error(bootError), bootError, t)}
          </div>
        ) : messages.length === 0 ? (
          <div className={styles.intro}>
            <div className={styles.introAvatar}>
              <ExpertAgentAvatar
                iconName={activeAgent.icon_name}
                iconUrl={activeAgent.icon_url}
                color={activeAgent.color}
                size={56}
                iconSize={28}
                managedRunner={
                  activeAgent.kind === "managed" &&
                  typeof activeAgent.config?.managed_runner === "string"
                    ? activeAgent.config.managed_runner
                    : null
                }
                shared={activeAgent.is_shared}
                owned={activeAgent.is_owner !== false}
                ownerName={activeAgent.owner_username}
              />
            </div>
            <div className={styles.introTitle}>
              {t("companyContext.ai.introTitle", "让 AI 帮你写企业上下文")}
            </div>
            <div className={styles.introDesc}>
              {t(
                "companyContext.ai.introDesc",
                "直接描述你的企业，或上传公司资料。AI 会读取、整理并更新下面的企业上下文文件，支持新增、修改和删除 tab。",
              )}
            </div>
            <div className={styles.quickPrompts}>
              {quickPrompts.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={styles.quickPrompt}
                  onClick={() => composerRef.current?.setPrefillText(item.text)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <MessageList
            messages={messages}
            agentId={agentId}
            isStreaming={isStreaming}
            sessionKey={threadId ?? undefined}
          />
        )}
      </div>

      <div className={styles.composer}>
        <ChatInput
          ref={composerRef}
          agentId={agentId}
          threadId={threadId}
          onSend={handleSend}
          onCancel={cancelStream}
          onNewChat={handleNewChat}
          isStreaming={isStreaming}
          disabled={booting || !threadId}
          showUploadButton
          placeholder={t(
            "companyContext.ai.inputPlaceholder",
            "描述你的企业，或上传资料让 AI 整理进企业上下文…",
          )}
        />
      </div>
    </div>
  );

  return (
    <div
      ref={panelRef}
      className={cx(
        styles.aiPanel,
        isResizing && styles.aiPanelResizing,
        folded && styles.aiPanelCollapsed,
      )}
      style={
        isMobile
          ? {
              height: folded ? 0 : "min(60vh, 520px)",
              minHeight: folded ? 0 : undefined,
              opacity: folded ? 0 : 1,
            }
          : {
              width: folded ? 0 : totalPanelWidth,
              minWidth: folded ? 0 : totalPanelWidth,
              opacity: folded ? 0 : 1,
            }
      }
      aria-hidden={folded || undefined}
      aria-label={t("companyContext.ai.title", "AI 帮写")}
    >
      {isMobile ? null : (
        <RailEdgeControl
          expanded
          side="start"
          chevron="right"
          onToggle={onCollapse}
          label={t("companyContext.ai.collapse", "收起 AI 帮写")}
          hint={t("companyContext.ai.collapse", "收起 AI 帮写")}
          onResizeStart={handleResizeStart}
          resizeLabel={t("companyContext.ai.resize", "调整 AI 帮写宽度")}
          resizeGripProps={resizeHandleProps}
        />
      )}
      {header}
      <div className={styles.panelRow}>
        {treeVisible ? (
          <div
            className={styles.treeSlot}
            style={isMobile ? undefined : { width: TREE_SLOT_WIDTH }}
          >
            {fileTree}
          </div>
        ) : null}
        <div className={styles.mainColumn}>{body}</div>
      </div>
    </div>
  );
}
