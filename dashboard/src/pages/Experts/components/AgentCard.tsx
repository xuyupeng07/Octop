// dashboard/src/pages/Experts/components/AgentCard.tsx
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Popconfirm, Switch, Tag, Tooltip } from "antd";
import { message } from "@/utils/antdMessage";
import { copyText } from "@/utils/copyText";

import {
  Copy,
  Pencil,
  Trash2,
  ChevronRight,
  AlertCircle,
  FolderOpen,
  RefreshCw,
  MessageSquare,
  Notebook,
  Settings2,
} from "lucide-react";
import WorkspaceDrawer from "../../Agent/Workspace/components/WorkspaceDrawer";
import MemoryCatalogDrawer from "./MemoryCatalogDrawer";
import { request } from "../../../api/request";
import type { OctopAgent } from "../../../context/AgentContext";
import { useAgent } from "../../../context/AgentContext";
import MbtiPersonaTag from "../../../components/MbtiPersonaTag";
import { ExpertIcon } from "./iconForName";
import { ManagedAvatarMark } from "./ManagedAvatarMark";
import {
  formatAgentError,
  formatAgentState,
  isAgentChatReady,
  isAgentModelConfigError,
  shortAgentError,
} from "../../../utils/agentError";
import { apiErrorMessage } from "../../../utils/apiError";
import styles from "../index.module.less";
import RemoteExpertHint from "../../Chat/components/RemoteExpertHint";
import { expertDeleteConfirm } from "../../../utils/remoteExpert";
import {
  SharedAvatarMark,
  SharedResourceBadge,
} from "../../../components/SharedResourceBadge";
import {
  canManageExpert,
  canReadAgentRuntimeStatus,
  isSharedExpertViewer,
} from "../../../utils/sharedExpert";
import { useCurrentUser } from "../../../hooks/useCurrentUser";
import type { PublishedExpert } from "../../../api/modules/publishedExperts";
import PublishTemplateButton from "./PublishTemplateButton";
import { AGENT_MEMORY_UI_ENABLED } from "../../../config/features";

const STATE_META: Record<
  string,
  { color: string; bg: string; spin?: boolean }
> = {
  running: { color: "#52c41a", bg: "rgba(82,196,26,0.12)" },
  stopped: { color: "#8c8c8c", bg: "rgba(140,140,140,0.10)" },
  created: { color: "#8c8c8c", bg: "rgba(140,140,140,0.10)" },
  failed: { color: "#ff4d4f", bg: "rgba(255,77,79,0.10)" },
  starting: { color: "#1677ff", bg: "rgba(22,119,255,0.10)", spin: true },
  stopping: { color: "#1677ff", bg: "rgba(22,119,255,0.10)", spin: true },
};

function getStateMeta(state: string) {
  return STATE_META[state] ?? STATE_META.stopped;
}

const TRANSIENT = new Set(["starting", "stopping"]);

export interface AgentCardProps {
  agent: OctopAgent;
  iconName?: string | null;
  iconUrl?: string | null;
  accentColor?: string | null;
  publishedExpert?: PublishedExpert | null;
  onPublishedChange?: () => void;
  onEdit: (agentId: string) => void;
  onDeleted: (agentId: string) => void;
  onStateChange: (agentId: string, newState: string) => void;
  /** Called when a start/stop poll settles (e.g. admin views another user's agents). */
  onPollSettled?: () => void;
}

export const AgentCard = memo(function AgentCard({
  agent,
  iconName,
  iconUrl,
  accentColor,
  publishedExpert = null,
  onPublishedChange,
  onEdit,
  onDeleted,
  onStateChange,
  onPollSettled,
}: AgentCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useCurrentUser();
  const { setActiveAgent, refresh: refreshAgents } = useAgent();
  const statusReadable = canReadAgentRuntimeStatus(agent, user);

  const [localState, setLocalState] = useState(agent.state);
  const [localError, setLocalError] = useState(agent.last_error);
  const [actionLoading, setActionLoading] = useState(false);
  const [workspaceDrawerOpen, setWorkspaceDrawerOpen] = useState(false);
  const [memoryCatalogOpen, setMemoryCatalogOpen] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [memorySlimming, setMemorySlimming] = useState(false);
  const maintPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setLocalState(agent.state);
    setLocalError(agent.last_error);
  }, [agent.state, agent.last_error]);

  // Poll during transient states. Bridge shadows and shared viewers have no readable status.
  useEffect(() => {
    if (agent.bridge || !statusReadable || !TRANSIENT.has(localState)) {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    pollRef.current = setInterval(() => {
      request<{ state: string; last_error: string | null }>(
        `/agents/${agent.agent_id}/status`,
      )
        .then((s) => {
          setLocalState(s.state);
          setLocalError(s.last_error);
          onStateChange(agent.agent_id, s.state);
          if (!TRANSIENT.has(s.state)) {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            onPollSettled?.();
            void refreshAgents({ silent: true });
          }
        })
        .catch(() => {});
    }, 2000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [
    localState,
    agent.agent_id,
    agent.bridge,
    statusReadable,
    onStateChange,
    onPollSettled,
    refreshAgents,
  ]);

  useEffect(() => {
    if (
      !AGENT_MEMORY_UI_ENABLED ||
      agent.bridge ||
      !statusReadable ||
      localState !== "running"
    ) {
      setMemorySlimming(false);
      if (maintPollRef.current) {
        clearInterval(maintPollRef.current);
        maintPollRef.current = null;
      }
      return;
    }
    let cancelled = false;
    const startedAt = Date.now();
    const pull = () =>
      request<{
        memory_maintenance?: { phase?: string } | null;
      }>(`/agents/${agent.agent_id}/status`)
        .then((s) => {
          if (cancelled) return;
          const phase = s.memory_maintenance?.phase;
          const active =
            phase === "queued" || phase === "pruning" || phase === "compacting";
          setMemorySlimming(!!active);
          // First tick is ~1s after start; don't drop the poll on the
          // idle snapshot before compact begins. Keep going while active.
          if (
            !active &&
            Date.now() - startedAt > 15_000 &&
            maintPollRef.current
          ) {
            clearInterval(maintPollRef.current);
            maintPollRef.current = null;
          }
        })
        .catch(() => {});
    const start = setTimeout(pull, 800);
    maintPollRef.current = setInterval(pull, 2000);
    return () => {
      cancelled = true;
      clearTimeout(start);
      if (maintPollRef.current) {
        clearInterval(maintPollRef.current);
        maintPollRef.current = null;
      }
    };
  }, [localState, agent.agent_id, agent.bridge, statusReadable]);

  const isTransient = TRANSIENT.has(localState);
  const switchChecked = localState === "running" || localState === "starting";

  const handleToggle = useCallback(
    async (checked: boolean) => {
      setActionLoading(true);
      try {
        if (checked) {
          await request(`/agents/${agent.agent_id}/start`, { method: "POST" });
          setLocalState("starting");
          onStateChange(agent.agent_id, "starting");
          message.success(t("experts.agentStarted", { name: agent.name }));
        } else {
          await request(`/agents/${agent.agent_id}/stop`, { method: "POST" });
          setLocalState("stopping");
          onStateChange(agent.agent_id, "stopping");
          message.success(t("experts.agentStopped", { name: agent.name }));
        }
      } catch (error) {
        message.error(
          apiErrorMessage(
            error,
            checked
              ? t("experts.agentStartFailed")
              : t("experts.agentStopFailed"),
            t,
          ),
        );
      } finally {
        setActionLoading(false);
      }
    },
    [agent.agent_id, agent.name, t, onStateChange],
  );

  const handleDelete = useCallback(async () => {
    try {
      await request(`/agents/${agent.agent_id}`, { method: "DELETE" });
      message.success(t("experts.agentDeleted", { name: agent.name }));
      onDeleted(agent.agent_id);
    } catch {
      message.error(t("experts.agentDeleteFailed"));
    }
  }, [agent.agent_id, agent.name, t, onDeleted]);

  const handleReload = useCallback(async () => {
    setActionLoading(true);
    try {
      await request(`/agents/${agent.agent_id}/reload`, { method: "POST" });
      message.success(t("experts.agentReloadSuccess", { name: agent.name }));
    } catch {
      message.error(t("experts.agentReloadFailed"));
    } finally {
      setActionLoading(false);
    }
  }, [agent.agent_id, agent.name, t]);

  const handleOpenChat = useCallback(() => {
    setActiveAgent(agent.agent_id);
    navigate(`/chat/${agent.agent_id}`);
  }, [agent.agent_id, setActiveAgent, navigate]);

  const handleOpenDetail = useCallback(
    (tab = "skills") => {
      navigate(`/experts/${agent.agent_id}/${tab}`, {
        state: { from: `${location.pathname}${location.search}` },
      });
    },
    [agent.agent_id, location.pathname, location.search, navigate],
  );

  const copyAgentId = useCallback(async () => {
    const ok = await copyText(agent.agent_id);
    if (ok) message.success(t("common.copied"));
    else message.error(t("common.copyFailed"));
  }, [agent.agent_id, t]);

  const accent = accentColor || "#6366f1";
  const meta = getStateMeta(localState);
  const friendlyError = formatAgentError(localError, t);
  const cardError = shortAgentError(localError, t);
  const modelConfigError = isAgentModelConfigError(localError);
  const chatReady = isAgentChatReady(localState);
  const sharedViewer = isSharedExpertViewer(agent);
  const canManage = canManageExpert(agent, user);
  const deleteConfirm = expertDeleteConfirm(agent, t);

  return (
    <>
      <div
        className={styles.agentCard2}
        style={{ "--agent-accent": accent } as React.CSSProperties}
      >
        {/* Header */}
        <div className={styles.agentCard2Header}>
          <SharedAvatarMark
            shared={agent.is_shared}
            owned={!sharedViewer}
            ownerName={agent.owner_username}
          >
            <ManagedAvatarMark
              runner={
                agent.kind === "managed" &&
                typeof agent.config?.managed_runner === "string"
                  ? agent.config.managed_runner
                  : null
              }
            >
              <div className={styles.agentCard2Icon}>
                <ExpertIcon
                  iconUrl={iconUrl ?? agent.icon_url}
                  iconName={iconName ?? agent.icon_name}
                  size={iconUrl ?? agent.icon_url ? 52 : 26}
                />
              </div>
            </ManagedAvatarMark>
          </SharedAvatarMark>

          <div className={styles.agentCard2TitleBlock}>
            <div className={styles.agentCard2NameRow}>
              {canManage ? (
                <Link
                  to={`/experts/${agent.agent_id}/skills`}
                  state={{ from: `${location.pathname}${location.search}` }}
                  className={`${styles.agentCard2Name} ${styles.agentCard2NameLink}`}
                  title={t("experts.detail.configure")}
                >
                  {agent.name}
                </Link>
              ) : (
                <div className={styles.agentCard2Name}>{agent.name}</div>
              )}
              <SharedResourceBadge
                shared={Boolean(agent.is_shared) && !sharedViewer}
                owned
                ownerName={agent.owner_username}
              />
              <RemoteExpertHint agent={agent} />
            </div>
            <div className={styles.agentCardIdRow}>
              <Tooltip title={t("experts.copyAgentId")}>
                <button
                  type="button"
                  className={styles.agentCardId}
                  onClick={() => void copyAgentId()}
                >
                  <span className={styles.agentCardIdLabel}>
                    {t("experts.agentId")}
                  </span>
                  <span className={styles.agentCardIdValue}>
                    {agent.agent_id}
                  </span>
                  <Copy size={11} className={styles.agentCardIdIcon} />
                </button>
              </Tooltip>
            </div>
            <div className={styles.agentCard2Meta}>
              <div
                className={styles.agentCard2State}
                style={{ color: meta.color, background: meta.bg }}
              >
                <span
                  className={meta.spin ? styles.stateDotSpin : styles.stateDot2}
                  style={!meta.spin ? { background: meta.color } : undefined}
                />
                {formatAgentState(localState, t)}
              </div>
              {AGENT_MEMORY_UI_ENABLED && memorySlimming && (
                <Tag color="processing">{t("experts.memorySlimming")}</Tag>
              )}
              {agent.kind === "managed" ? null : (
                <MbtiPersonaTag
                  value={agent.persona_mbti}
                  onClick={
                    canManage ? () => handleOpenDetail("mbti") : undefined
                  }
                />
              )}
            </div>
          </div>

          {canManage && (
            <div className={styles.agentCard2HeaderActions}>
              <Switch
                size="small"
                checked={switchChecked}
                loading={isTransient || actionLoading}
                onChange={(checked) => void handleToggle(checked)}
                className={styles.agentCard2Switch}
              />
            </div>
          )}
        </div>

        {/* Description */}
        <p className={styles.agentCard2Desc}>{agent.description || "\u00a0"}</p>

        {/* Error */}
        {localState === "failed" && friendlyError && (
          <div className={styles.agentCardErrorWrap}>
            <Tooltip
              title={friendlyError}
              mouseEnterDelay={0.3}
              overlayStyle={{ maxWidth: 360 }}
            >
              <div className={styles.agentCardError}>
                <AlertCircle size={13} className={styles.agentCardErrorIcon} />
                <span className={styles.agentCardErrorText}>{cardError}</span>
              </div>
            </Tooltip>
            {modelConfigError && (
              <button
                type="button"
                className={styles.agentCardErrorAction}
                onClick={() => navigate("/admin/models")}
              >
                {t("modelConfig.configureButton")}
              </button>
            )}
          </div>
        )}

        {/* Footer actions */}
        <div className={styles.agentCard2Footer}>
          {AGENT_MEMORY_UI_ENABLED && !canManage && sharedViewer && (
            <Tooltip title={t("memory.title", "记忆")} mouseEnterDelay={0.5}>
              <button
                type="button"
                className={styles.agentCard2MemoryBtn}
                onClick={() => setMemoryCatalogOpen(true)}
                aria-label={t("experts.memoryBtn", "记忆")}
              >
                <Notebook size={13} />
                {t("experts.memoryBtn", "记忆")}
              </button>
            </Tooltip>
          )}
          {canManage && (
            <>
              <Tooltip
                title={
                  chatReady
                    ? t("pageShell.workspace.title")
                    : t("workspace.requiresRunning")
                }
                mouseEnterDelay={0.5}
              >
                <button
                  type="button"
                  className={styles.agentCard2EditBtn}
                  disabled={!chatReady}
                  onClick={() => setWorkspaceDrawerOpen(true)}
                  aria-label={t("pageShell.workspace.title")}
                >
                  <FolderOpen size={13} />
                </button>
              </Tooltip>

              <Tooltip title={t("experts.reloadAgent")} mouseEnterDelay={0.5}>
                <button
                  type="button"
                  className={styles.agentCard2EditBtn}
                  disabled={isTransient || actionLoading}
                  onClick={() => void handleReload()}
                  aria-label={t("experts.reloadAgent")}
                >
                  <RefreshCw size={13} />
                </button>
              </Tooltip>

              <Tooltip
                title={t("experts.detail.configure")}
                mouseEnterDelay={0.5}
              >
                <button
                  type="button"
                  className={styles.agentCard2EditBtn}
                  onClick={() => handleOpenDetail("skills")}
                  aria-label={t("experts.detail.configure")}
                >
                  <Settings2 size={13} />
                </button>
              </Tooltip>

              <Tooltip title={t("common.edit", "Edit")} mouseEnterDelay={0.5}>
                <button
                  type="button"
                  className={styles.agentCard2EditBtn}
                  onClick={() => onEdit(agent.agent_id)}
                  aria-label={t("common.edit", "Edit")}
                >
                  <Pencil size={13} />
                </button>
              </Tooltip>

              <Popconfirm
                title={deleteConfirm.title}
                description={deleteConfirm.description}
                onConfirm={() => void handleDelete()}
                okText={t("common.delete", "Delete")}
                cancelText={t("common.cancel")}
                okButtonProps={{ danger: true }}
              >
                <Tooltip
                  title={t("common.delete", "Delete")}
                  mouseEnterDelay={0.5}
                >
                  <button
                    type="button"
                    className={styles.agentCard2DelBtn}
                    aria-label={t("common.delete", "Delete")}
                  >
                    <Trash2 size={13} />
                  </button>
                </Tooltip>
              </Popconfirm>

              {onPublishedChange && (
                <PublishTemplateButton
                  agent={agent}
                  published={publishedExpert}
                  onChanged={onPublishedChange}
                  buttonClassName={styles.agentCard2EditBtn}
                />
              )}
            </>
          )}

          {chatReady ? (
            <button
              className={styles.agentCard2ChatBtn}
              style={{ color: accent, borderColor: `${accent}55` }}
              onClick={handleOpenChat}
            >
              <MessageSquare size={13} />
              {t("experts.openChat", "对话")}
              <ChevronRight size={13} />
            </button>
          ) : canManage &&
            (localState === "failed" ||
              localState === "stopped" ||
              localState === "created") ? (
            <button
              type="button"
              className={styles.agentCard2ChatBtn}
              style={{ color: accent, borderColor: `${accent}55` }}
              disabled={isTransient || actionLoading}
              onClick={() => void handleToggle(true)}
            >
              {localState === "failed"
                ? t("experts.retryStart", "重试启动")
                : t("experts.startAgent", "启动")}
            </button>
          ) : null}
        </div>
      </div>
      <WorkspaceDrawer
        agentId={agent.agent_id}
        open={workspaceDrawerOpen}
        onClose={() => setWorkspaceDrawerOpen(false)}
      />
      {AGENT_MEMORY_UI_ENABLED ? (
        <MemoryCatalogDrawer
          agentId={agent.agent_id}
          open={memoryCatalogOpen}
          onClose={() => setMemoryCatalogOpen(false)}
        />
      ) : null}
    </>
  );
});
