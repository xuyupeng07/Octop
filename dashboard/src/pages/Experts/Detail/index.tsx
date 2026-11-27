import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { Button, Dropdown, Empty, Spin, Switch, Tooltip } from "antd";
import type { MenuProps } from "antd";
import {
  ArrowLeft,
  Bot,
  Brain,
  Copy,
  FolderOpen,
  MessageSquare,
  MoreHorizontal,
  Notebook,
  Pencil,
  Play,
  Puzzle,
  RefreshCw,
  Settings2,
  Sparkles,
  Waypoints,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { message } from "@/utils/antdMessage";

import PageShell, { pageShellStyles } from "../../../layouts/PageShell";
import TabBar from "../../../components/TabLabel/TabBar";
import MbtiPersonaTag from "../../../components/MbtiPersonaTag";
import { SharedResourceBadge } from "../../../components/SharedResourceBadge";
import { useAgent, type OctopAgent } from "../../../context/AgentContext";
import { useCurrentUser } from "../../../hooks/useCurrentUser";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { usePathTabs } from "../../../hooks/usePathTabs";
import {
  AGENT_MEMORY_UI_ENABLED,
  MBTI_UI_ENABLED,
} from "../../../config/features";
import { request } from "../../../api/request";
import {
  PERSONALIZATION_TAB_PERMISSIONS,
  userCanKey,
} from "../../../utils/permissions";
import {
  canManageExpert,
  isOwnedExpert,
  isSharedExpertViewer,
} from "../../../utils/sharedExpert";
import { isTeamAgent } from "../../../utils/teamAgent";
import { isRemoteShadowAgent } from "../../../utils/remoteExpert";
import { isAgentChatReady } from "../../../utils/agentError";
import { copyText } from "../../../utils/copyText";
import { ExpertIcon } from "../components/iconForName";
import {
  ManagedAvatarMark,
  managedRunnerId,
} from "../components/ManagedAvatarMark";
import RemoteExpertHint from "../../Chat/components/RemoteExpertHint";
import EditAgentDrawer from "../components/EditAgentDrawer";
import TeamDrawer from "../components/TeamDrawer";
import WorkspaceDrawer from "../../Agent/Workspace/components/WorkspaceDrawer";
import SkillsTabs from "../../Agent/Skills/components/SkillsTabs";
import ToolsTabs from "../../Agent/Tools/ToolsTabs";
import SubagentManager from "../components/SubagentManager";
import MBTISelector from "../../Agent/Personalization/components/MBTISelector";
import AgentPluginsPanel from "../../Agent/Personalization/components/AgentPluginsPanel";
import MemoryPanel from "../../Agent/Memory/MemoryPanel";
import ChannelsPanel from "../../Agent/Channels/ChannelsPanel";
import ExpertSettingsPanel from "./ExpertSettingsPanel";
import styles from "./index.module.less";

type TabKey =
  | "skills"
  | "tools"
  | "plugins"
  | "subagents"
  | "mbti"
  | "memory"
  | "channels"
  | "settings";

const TAB_META: Record<TabKey, { labelKey: string; icon: LucideIcon }> = {
  skills: { labelKey: "personalization.tabs.skills", icon: Sparkles },
  tools: { labelKey: "personalization.tabs.tools", icon: Wrench },
  plugins: { labelKey: "personalization.tabs.plugins", icon: Puzzle },
  subagents: { labelKey: "personalization.tabs.subagents", icon: Bot },
  mbti: { labelKey: "personalization.tabs.mbti", icon: Brain },
  memory: { labelKey: "personalization.tabs.memory", icon: Notebook },
  channels: { labelKey: "personalization.tabs.channels", icon: Waypoints },
  settings: { labelKey: "experts.detail.settings", icon: Settings2 },
};

function useAgentRuntime(agent: OctopAgent) {
  const { t } = useTranslation();
  const { refresh } = useAgent();
  const [state, setState] = useState(agent.state);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setState(agent.state);
  }, [agent.state]);

  useEffect(() => {
    if (state !== "starting" && state !== "stopping") return;
    const timer = setInterval(() => {
      request<{ state: string }>(`/agents/${agent.agent_id}/status`)
        .then((next) => {
          setState(next.state);
          if (next.state !== "starting" && next.state !== "stopping") {
            clearInterval(timer);
            void refresh({ silent: true, force: true });
          }
        })
        .catch(() => {
          clearInterval(timer);
        });
    }, 1500);
    return () => clearInterval(timer);
  }, [agent.agent_id, refresh, state]);

  const toggle = useCallback(
    async (checked: boolean) => {
      setBusy(true);
      try {
        await request(
          `/agents/${agent.agent_id}/${checked ? "start" : "stop"}`,
          {
            method: "POST",
          },
        );
        setState(checked ? "starting" : "stopping");
        message.success(
          checked
            ? t("experts.agentStarted", { name: agent.name })
            : t("experts.agentStopped", { name: agent.name }),
        );
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : checked
            ? t("experts.agentStartFailed")
            : t("experts.agentStopFailed"),
        );
      } finally {
        setBusy(false);
      }
    },
    [agent.agent_id, agent.name, t],
  );

  return { state, busy, toggle };
}

/** Route shell: resolve the agent id before mounting the tabbed view. */
export default function ExpertDetailPage() {
  const { agentId } = useParams<{ agentId: string }>();
  if (!agentId) return <Navigate to="/experts" replace />;
  return <ExpertDetailLoader agentId={agentId} />;
}

function ExpertDetailLoader({ agentId }: { agentId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { agents, loading } = useAgent();
  const agent = agents.find((item) => item.agent_id === agentId) ?? null;

  if (loading && !agent) {
    return (
      <PageShell title={t("nav.experts")} fill>
        <div className={styles.centerState}>
          <Spin />
        </div>
      </PageShell>
    );
  }

  if (!agent) {
    return (
      <PageShell title={t("nav.experts")} fill>
        <div className={styles.centerState}>
          <Empty description={t("experts.detail.notFound")}>
            <Button onClick={() => navigate("/experts")}>
              {t("nav.experts")}
            </Button>
          </Empty>
        </div>
      </PageShell>
    );
  }

  return <ExpertDetailBody agent={agent} />;
}

function ExpertDetailBody({ agent }: { agent: OctopAgent }) {
  const user = useCurrentUser();
  const remote = isRemoteShadowAgent(agent);
  const canManage = canManageExpert(agent, user) && !remote;
  if (!canManage) return <ReadOnlyExpertDetail agent={agent} />;
  return <EditableExpertDetail agent={agent} />;
}

function ReadOnlyExpertDetail({ agent }: { agent: OctopAgent }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { setActiveAgent } = useAgent();
  const user = useCurrentUser();
  const remote = isRemoteShadowAgent(agent);
  const shared = isSharedExpertViewer(agent, user);
  const backTo =
    typeof location.state?.from === "string" ? location.state.from : "/experts";

  const openChat = () => {
    setActiveAgent(agent.agent_id);
    navigate(`/chat/${agent.agent_id}`);
  };

  return (
    <PageShell
      title={agent.name}
      fill
      header={
        <DetailHeader
          agent={agent}
          state={agent.state}
          busy={false}
          canManage={false}
          isTeam={isTeamAgent(agent)}
          mbtiAllowed={false}
          onChat={openChat}
          onBack={() => navigate(backTo)}
        />
      }
    >
      <div className={styles.readOnly}>
        <Empty
          description={
            remote
              ? t("experts.detail.remoteReadOnly")
              : shared
              ? t("experts.detail.sharedReadOnly")
              : t("experts.detail.notFound")
          }
        >
          <Button type="primary" onClick={openChat}>
            {t("experts.openChat")}
          </Button>
        </Empty>
      </div>
    </PageShell>
  );
}

function EditableExpertDetail({ agent }: { agent: OctopAgent }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useCurrentUser();
  const isMobile = useIsMobile();
  const { agents, setActiveAgent, refresh } = useAgent();
  const { state, busy, toggle } = useAgentRuntime(agent);
  const isTeam = isTeamAgent(agent);
  const [editOpen, setEditOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const agentId = agent.agent_id;
  const basePath = `/experts/${agentId}`;
  const backTo =
    typeof location.state?.from === "string" ? location.state.from : "/experts";

  const canTab = useCallback(
    (tab: TabKey) => {
      if (tab === "settings") return !isTeam;
      if (tab === "memory") {
        return (
          AGENT_MEMORY_UI_ENABLED &&
          userCanKey(user, PERSONALIZATION_TAB_PERMISSIONS.memory)
        );
      }
      if (tab === "mbti") {
        return (
          MBTI_UI_ENABLED &&
          agent.kind !== "managed" &&
          userCanKey(user, PERSONALIZATION_TAB_PERMISSIONS.mbti)
        );
      }
      return userCanKey(user, PERSONALIZATION_TAB_PERMISSIONS[tab]);
    },
    [agent.kind, isTeam, user],
  );

  const visibleTabs = useMemo(() => {
    const order: TabKey[] = isTeam
      ? ["memory", "channels"]
      : [
          "skills",
          "tools",
          "plugins",
          "subagents",
          "mbti",
          "memory",
          "channels",
          "settings",
        ];
    return order.filter(canTab);
  }, [canTab, isTeam]);

  const tabKeys = useMemo<TabKey[]>(
    () => (visibleTabs.length > 0 ? visibleTabs : ["channels"]),
    [visibleTabs],
  );
  const defaultTab = visibleTabs[0] ?? "channels";

  const { activeTab, handleTabChange, isMounted } = usePathTabs<TabKey>({
    basePath,
    tabs: tabKeys,
    storageKey: `octop:expert-config:${agentId}:tab`,
    defaultTab,
    isAllowed: (tab) => visibleTabs.includes(tab),
  });

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.includes(activeTab)) {
      navigate(`${basePath}/${defaultTab}`, { replace: true });
    }
  }, [activeTab, basePath, defaultTab, navigate, visibleTabs]);

  const teamExperts = useMemo(
    () =>
      agents.filter(
        (item) =>
          item.kind !== "team" && (isOwnedExpert(item) || item.is_shared),
      ),
    [agents],
  );

  const openChat = useCallback(() => {
    setActiveAgent(agentId);
    navigate(`/chat/${agentId}`);
  }, [agentId, navigate, setActiveAgent]);

  const openDetailTab = useCallback(
    (tab: TabKey) => {
      navigate(`${basePath}/${tab}`);
    },
    [basePath, navigate],
  );

  const handleCopyId = useCallback(async () => {
    const ok = await copyText(agentId);
    if (ok) message.success(t("common.copied"));
    else message.error(t("common.copyFailed"));
  }, [agentId, t]);

  const handleReload = useCallback(async () => {
    try {
      await request(`/agents/${agentId}/reload`, { method: "POST" });
      message.success(t("experts.agentReloadSuccess", { name: agent.name }));
      void refresh({ silent: true, force: true });
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : t("experts.agentReloadFailed"),
      );
    }
  }, [agentId, agent.name, refresh, t]);

  const tabItems = visibleTabs.map((tab) => ({
    key: tab,
    labelKey: TAB_META[tab].labelKey,
    icon: TAB_META[tab].icon,
  }));

  const headerTabs =
    visibleTabs.length > 1 ? (
      <TabBar
        tabs={tabItems}
        activeKey={activeTab}
        onChange={(key) => handleTabChange(key)}
      />
    ) : undefined;

  const panel = (tab: TabKey, node: React.ReactNode) =>
    isMounted(tab) ? (
      <div
        className={styles.panel}
        style={{ display: activeTab === tab ? "flex" : "none" }}
        aria-hidden={activeTab !== tab}
      >
        {node}
      </div>
    ) : null;

  if (visibleTabs.length === 0) {
    return (
      <PageShell
        title={agent.name}
        fill
        header={
          <DetailHeader
            agent={agent}
            state={state}
            busy={busy}
            canManage
            isTeam={isTeam}
            mbtiAllowed={false}
            onToggle={(checked) => void toggle(checked)}
            onChat={openChat}
            onBack={() => navigate(backTo)}
            onEdit={() => (isTeam ? setTeamOpen(true) : setEditOpen(true))}
            onCopyId={() => void handleCopyId()}
          />
        }
      >
        <div className={styles.centerState}>
          <Empty description={t("experts.detail.notFound")} />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell
      title={agent.name}
      fill
      header={
        <DetailHeader
          agent={agent}
          state={state}
          busy={busy}
          canManage
          isTeam={isTeam}
          mbtiAllowed={
            !isTeam &&
            MBTI_UI_ENABLED &&
            agent.kind !== "managed" &&
            visibleTabs.includes("mbti")
          }
          onToggle={(checked) => void toggle(checked)}
          onChat={openChat}
          onBack={() => navigate(backTo)}
          onEdit={() => (isTeam ? setTeamOpen(true) : setEditOpen(true))}
          onWorkspace={() => setWorkspaceOpen(true)}
          onReload={() => void handleReload()}
          onCopyId={() => void handleCopyId()}
          onMbti={() => openDetailTab("mbti")}
        />
      }
      headerTabs={headerTabs}
    >
      <div className={styles.panels}>
        {panel(
          "skills",
          <div className={pageShellStyles.fillChild}>
            <SkillsTabs agentId={agentId} />
          </div>,
        )}
        {panel(
          "tools",
          <div className={pageShellStyles.fillChild}>
            <ToolsTabs agentId={agentId} managed={agent.kind === "managed"} />
          </div>,
        )}
        {panel(
          "plugins",
          <div className={pageShellStyles.fillChild}>
            <AgentPluginsPanel agentId={agentId} />
          </div>,
        )}
        {panel(
          "subagents",
          <SubagentManager
            key={agentId}
            agentId={agentId}
            agentState={state}
            fillHeight={isMobile}
          />,
        )}
        {panel(
          "mbti",
          <div className={pageShellStyles.fillChild}>
            <MBTISelector
              key={agentId}
              agentId={agentId}
              showHeader={false}
              showTestAction
            />
          </div>,
        )}
        {AGENT_MEMORY_UI_ENABLED &&
          panel(
            "memory",
            <div className={pageShellStyles.fillChild}>
              <MemoryPanel agentId={agentId} fill />
            </div>,
          )}
        {panel(
          "channels",
          <div className={pageShellStyles.fillChild}>
            <ChannelsPanel agentId={agentId} />
          </div>,
        )}
        {panel(
          "settings",
          <ExpertSettingsPanel
            agent={agent}
            onOpenWorkspace={() => setWorkspaceOpen(true)}
            onDeleted={() => navigate("/experts")}
          />,
        )}
      </div>

      <EditAgentDrawer
        open={editOpen}
        agent={agent}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          void refresh({ silent: true, force: true });
        }}
      />
      <TeamDrawer
        open={teamOpen}
        mode="edit"
        team={isTeam ? agent : null}
        experts={teamExperts}
        onClose={() => setTeamOpen(false)}
        onSaved={() => {
          setTeamOpen(false);
          void refresh({ silent: true, force: true });
        }}
        onIconUrlChange={() => {
          void refresh({ silent: true });
        }}
      />
      <WorkspaceDrawer
        agentId={agentId}
        open={workspaceOpen}
        onClose={() => setWorkspaceOpen(false)}
      />
    </PageShell>
  );
}

interface DetailHeaderProps {
  agent: OctopAgent;
  state: string;
  busy: boolean;
  canManage: boolean;
  isTeam: boolean;
  mbtiAllowed: boolean;
  onToggle?: (checked: boolean) => void;
  onChat: () => void;
  onBack: () => void;
  onEdit?: () => void;
  onWorkspace?: () => void;
  onReload?: () => void;
  onCopyId?: () => void;
  onMbti?: () => void;
}

function DetailHeader({
  agent,
  state,
  busy,
  canManage,
  isTeam,
  mbtiAllowed,
  onToggle,
  onChat,
  onBack,
  onEdit,
  onWorkspace,
  onReload,
  onCopyId,
  onMbti,
}: DetailHeaderProps) {
  const { t } = useTranslation();
  const chatReady = isAgentChatReady(state, agent);
  const running = state === "running" || state === "starting";
  const startable = canManage && !chatReady && Boolean(onToggle);
  const switchLabel = running ? t("experts.agentDisable") : t("common.enable");

  const menuItems: MenuProps["items"] = [
    ...(canManage && onEdit
      ? [
          {
            key: "edit",
            icon: <Pencil size={14} />,
            label: isTeam ? t("experts.teams.editTitle") : t("common.edit"),
            onClick: onEdit,
          },
        ]
      : []),
    ...(canManage && !isTeam && onWorkspace
      ? [
          {
            key: "workspace",
            icon: <FolderOpen size={14} />,
            label: t("pageShell.workspace.title"),
            onClick: onWorkspace,
            disabled: !chatReady,
          },
        ]
      : []),
    ...(canManage && !isTeam && onReload
      ? [
          {
            key: "reload",
            icon: <RefreshCw size={14} />,
            label: t("experts.reloadAgent"),
            onClick: onReload,
            disabled: busy || state === "starting" || state === "stopping",
          },
        ]
      : []),
    ...(onCopyId
      ? [
          {
            key: "copy",
            icon: <Copy size={14} />,
            label: t("experts.copyAgentId"),
            onClick: onCopyId,
          },
        ]
      : []),
  ];

  return (
    <div className={styles.header}>
      <div className={styles.topRow}>
        <button type="button" className={styles.backBtn} onClick={onBack}>
          <ArrowLeft size={14} />
          {t("nav.experts")}
        </button>

        <div className={styles.actions}>
          {canManage && onToggle ? (
            <Tooltip title={switchLabel} mouseEnterDelay={0.3}>
              <Switch
                size="small"
                checked={running}
                loading={busy || state === "starting" || state === "stopping"}
                onChange={onToggle}
                aria-label={switchLabel}
              />
            </Tooltip>
          ) : null}
          <Button
            type="primary"
            size="middle"
            icon={startable ? <Play size={14} /> : <MessageSquare size={14} />}
            onClick={startable ? () => onToggle?.(true) : onChat}
            disabled={!startable && !chatReady && !agent.bridge}
          >
            {startable ? t("experts.startAgent") : t("experts.openChat")}
          </Button>
          {canManage && menuItems && menuItems.length > 0 ? (
            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Tooltip title={t("common.more")}>
                <button
                  type="button"
                  className={styles.moreBtn}
                  aria-label={t("common.more")}
                >
                  <MoreHorizontal size={16} />
                </button>
              </Tooltip>
            </Dropdown>
          ) : null}
        </div>
      </div>

      <div className={styles.identityRow}>
        <ManagedAvatarMark runner={managedRunnerId(agent)}>
          <div className={styles.avatar}>
            <ExpertIcon
              iconUrl={agent.icon_url}
              iconName={agent.icon_name}
              size={agent.icon_url ? 40 : 22}
            />
          </div>
        </ManagedAvatarMark>

        <div className={styles.identity}>
          <div className={styles.nameRow}>
            <h1 className={styles.name}>{agent.name}</h1>
            <SharedResourceBadge
              shared={Boolean(agent.is_shared)}
              owned
              ownerName={agent.owner_username}
            />
            <MbtiPersonaTag
              value={agent.persona_mbti}
              onClick={mbtiAllowed ? onMbti : undefined}
            />
            {state === "failed" ? (
              <span className={styles.stateError}>
                <span className={styles.stateDot} aria-hidden />
                {t("common.agentState.failed")}
              </span>
            ) : null}
            <RemoteExpertHint agent={agent} />
          </div>
          {agent.description ? (
            <p className={styles.description} title={agent.description}>
              {agent.description}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
