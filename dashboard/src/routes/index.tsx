import { lazy, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import {
  AGENT_MEMORY_UI_ENABLED,
  CLOUD_COLLAB_UI_ENABLED,
} from "../config/features";
import { useServerCapabilities } from "../hooks/useServerCapabilities";
import ResourceHub from "../layouts/ResourceHub";
import { useAgent, type OctopAgent } from "../context/AgentContext";
import { isOwnedExpert } from "../utils/sharedExpert";

// Lazy-loaded pages — Common
const ExpertsPage = lazy(() => import("../pages/Experts"));
const ExpertDetailPage = lazy(() => import("../pages/Experts/Detail"));
const CronJobsPage = lazy(() => import("../pages/Control/CronJobs"));
const ConnectorsPage = lazy(() => import("../pages/Agent/Connectors"));
const SkillPackagesPage = lazy(() => import("../pages/SkillPackages"));
const KnowledgeBasesPage = lazy(() => import("../pages/KnowledgeBases"));
const CompanyContextPage = lazy(() => import("../pages/CompanyContext"));
const BridgePage = lazy(() => import("../pages/Settings/Bridge"));
const ACPPage = lazy(() => import("../pages/Agent/ACP"));
const TokenUsagePage = lazy(() => import("../pages/Control/TokenUsage"));

// Lazy-loaded pages — Control
const RemoteDesktopPage = lazy(() => import("../pages/Control/RemoteDesktop"));
const WorkbenchPage = lazy(() => import("../pages/Control/Workbench"));

// Lazy-loaded pages — Settings
const ModelsPage = lazy(() => import("../pages/Settings/Models"));

// Lazy-loaded pages — Admin
const OctopAdminUsersPage = lazy(() => import("../pages/Admin/Users"));
const AdminUsagePage = lazy(() => import("../pages/Admin/Usage"));
const AdminSecurityPage = lazy(() => import("../pages/Settings/Security"));
const AdvancedSettingsPage = lazy(
  () => import("../pages/Settings/AdvancedSettings"),
);
const AdminStoragePage = lazy(() => import("../pages/Admin/Storage"));
const AdminPluginsPage = lazy(() => import("../pages/Admin/Plugins"));

// Misc
const PwaDebugPage = lazy(() => import("../pages/PwaDebug"));
const NotFoundPage = lazy(() => import("../components/NotFoundPage"));

function RedirectPreserveSearch({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}

/**
 * Host-hidden surfaces keep their routes in the tree but bounce direct URLs.
 * The pages and their APIs are disabled by the same server capability.
 */
function AgentCollabGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { loading, agentCollabEnabled } = useServerCapabilities();
  if (loading) return null;
  if (!agentCollabEnabled) {
    return <Navigate to={`/chat${location.search}${location.hash}`} replace />;
  }
  return <>{children}</>;
}

function RemoteDesktopGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { loading, remoteDesktopEnabled } = useServerCapabilities();
  if (loading) return null;
  if (!remoteDesktopEnabled) {
    return <Navigate to={`/chat${location.search}${location.hash}`} replace />;
  }
  return <>{children}</>;
}

const LEGACY_PERSONALIZATION_TABS = new Set([
  "skills",
  "tools",
  "plugins",
  "subagents",
  "mbti",
  "memory",
  "channels",
]);

/**
 * Pick the expert a legacy config link should open: the current expert when it
 * is configurable, otherwise the first owned one. Shared experts stay readable
 * in chat but cannot hold configuration.
 */
function legacyConfigTarget(
  activeAgentId: string | null,
  agents: OctopAgent[],
  tab: string,
): string | null {
  const active = activeAgentId
    ? agents.find((agent) => agent.agent_id === activeAgentId)
    : undefined;
  const teamTab =
    tab === "channels" || (AGENT_MEMORY_UI_ENABLED && tab === "memory");
  if (
    active &&
    (isOwnedExpert(active) || (teamTab && active.kind === "team"))
  ) {
    return active.agent_id;
  }
  return (
    agents.find((agent) => agent.kind !== "team" && isOwnedExpert(agent))
      ?.agent_id ??
    active?.agent_id ??
    null
  );
}

/** Old top-level config routes now live inside the expert detail page. */
function LegacyTabRedirect({ tab }: { tab: string }) {
  const { activeAgentId, agents, loading } = useAgent();
  if (loading) return null;
  const target = legacyConfigTarget(activeAgentId, agents, tab);
  return (
    <Navigate to={target ? `/experts/${target}/${tab}` : "/experts"} replace />
  );
}

function LegacyPersonalizationRedirect() {
  const location = useLocation();
  const { activeAgentId, agents, loading } = useAgent();
  if (loading) return null;
  const segment = location.pathname
    .replace(/^\/personalization\/?/, "")
    .split("/")[0];
  const normalized =
    segment === "memory" && !AGENT_MEMORY_UI_ENABLED ? "skills" : segment;
  const tab =
    normalized && LEGACY_PERSONALIZATION_TABS.has(normalized)
      ? normalized
      : "skills";
  const target = legacyConfigTarget(activeAgentId, agents, tab);
  return (
    <Navigate to={target ? `/experts/${target}/${tab}` : "/experts"} replace />
  );
}

export interface RouteConfig {
  path: string;
  element: React.ReactNode;
  /** When true, the route uses a wrapper component instead of a plain element */
  useWrapper?: boolean;
}

export const pathToKey: Record<string, string> = {
  "/chat": "chat",
  "/company-context": "company-context",
  // Common
  // 专家 / 技能包 / 知识库 / 自动化 / 连接器 share one sidebar entry ("resources").
  "/experts": "resources",
  "/tasks": "resources",
  "/connectors": "resources",
  "/skill-packages": "resources",
  "/knowledge-bases": "resources",
  "/bridge": "bridge",
  "/personalization": "resources",
  "/personalization/skills": "resources",
  "/personalization/tools": "resources",
  "/personalization/plugins": "resources",
  "/personalization/subagents": "resources",
  "/personalization/channels": "resources",
  "/personalization/mbti": "resources",
  "/personalization/memory": "resources",
  "/skills": "resources",
  "/token-usage": "token-usage",
  "/agent-config": "resources",
  // Control
  "/acp": "acp",
  "/channels": "resources",
  "/workbench": "resources",
  "/workbench/terminal": "resources",
  "/workbench/browser": "resources",
  "/workbench/cloud": "resources",
  "/terminal": "workbench",
  "/remote-browser": "workbench",
  "/remote-desktop": "remote-desktop",
  "/remote-desktop/desktop": "remote-desktop",
  "/remote-desktop/phone": "remote-desktop",
  "/remote-desktop/phone/screen": "remote-desktop",
  "/remote-desktop/phone/shell": "remote-desktop",
  "/remote-phone": "remote-desktop",
  "/remote-android": "remote-desktop",
  "/subagents": "resources",
  "/mbti": "resources",
  "/memory": "resources",
  // Admin
  "/admin/models": "models",
  // Admin
  "/admin/users": "admin-users",
  "/admin/usage": "admin-usage",
  "/admin/backend": "admin-storage",
  "/admin/plugins": "admin-plugins",
  "/admin/advanced": "admin-advanced",
  "/admin/security": "admin-security",
};

/**
 * Pages that should fill the entire content area without padding/scroll wrapper.
 */
export const FULLSCREEN_PATHS = new Set([
  "/chat",
  "/remote-desktop",
  "/remote-desktop/desktop",
  "/remote-desktop/phone",
  "/remote-desktop/phone/screen",
  "/remote-desktop/phone/shell",
  "/remote-phone",
]);

/**
 * Pages that provide their own compact mobile header.
 */
export const SELF_HEADER_PATHS = new Set<string>([]);

/** Mobile-only fullscreen pages (custom header + no content padding). */
export const MOBILE_FULLSCREEN_PATHS = new Set<string>([]);

export function isWorkbenchPath(pathname: string): boolean {
  return pathname === "/workbench" || pathname.startsWith("/workbench/");
}

export function isRemoteDesktopPath(pathname: string): boolean {
  return (
    pathname === "/remote-desktop" || pathname.startsWith("/remote-desktop/")
  );
}

export function isPersonalizationPath(pathname: string): boolean {
  return (
    pathname === "/personalization" || pathname.startsWith("/personalization/")
  );
}

export function resolveSelectedKey(pathname: string): string {
  if (pathToKey[pathname]) return pathToKey[pathname];
  if (pathname.startsWith("/chat/")) return "chat";
  if (pathname.startsWith("/experts/")) return "resources";
  if (pathname.startsWith("/workbench/")) return "resources";
  if (pathname.startsWith("/remote-desktop/")) return "remote-desktop";
  if (pathname.startsWith("/personalization/")) return "resources";
  return "";
}

/** Remote Desktop hub + tabs share one capability gate. */
const remoteDesktopRouteElement = (
  <RemoteDesktopGate>
    <RemoteDesktopPage />
  </RemoteDesktopGate>
);

export const routeConfigs: RouteConfig[] = [
  // Chat (handled via ChatWithKey wrapper in MainLayout)
  { path: "/chat", element: null, useWrapper: true },
  { path: "/chat/:agentId", element: null, useWrapper: true },
  { path: "/chat/:agentId/:threadId", element: null, useWrapper: true },

  // Common
  { path: "/company-context", element: <CompanyContextPage /> },
  {
    path: "/experts",
    element: (
      <ResourceHub tab="experts">
        <ExpertsPage />
      </ResourceHub>
    ),
  },
  {
    path: "/experts/:agentId/*",
    element: (
      <ResourceHub tab="experts">
        <ExpertDetailPage />
      </ResourceHub>
    ),
  },
  {
    path: "/tasks",
    element: (
      <ResourceHub tab="tasks">
        <CronJobsPage />
      </ResourceHub>
    ),
  },
  {
    path: "/connectors",
    element: (
      <ResourceHub tab="connectors">
        <ConnectorsPage />
      </ResourceHub>
    ),
  },
  {
    path: "/skill-packages",
    element: (
      <ResourceHub tab="skills">
        <SkillPackagesPage />
      </ResourceHub>
    ),
  },
  {
    path: "/knowledge-bases",
    element: (
      <ResourceHub tab="knowledge">
        <KnowledgeBasesPage />
      </ResourceHub>
    ),
  },
  {
    path: "/bridge",
    element: CLOUD_COLLAB_UI_ENABLED ? (
      <BridgePage />
    ) : (
      <Navigate to="/chat" replace />
    ),
  },
  {
    path: "/personalization/acp",
    element: <RedirectPreserveSearch to="/acp" />,
  },
  { path: "/personalization/*", element: <LegacyPersonalizationRedirect /> },
  { path: "/skills", element: <LegacyTabRedirect tab="skills" /> },
  { path: "/token-usage", element: <TokenUsagePage /> },

  // Control (RequirePermission via pathPermissionKeys in MainLayout)
  {
    path: "/acp",
    element: (
      <AgentCollabGate>
        <ACPPage />
      </AgentCollabGate>
    ),
  },
  { path: "/channels", element: <LegacyTabRedirect tab="channels" /> },
  // 浏览器与终端 (terminal + browser) lives inside the resource hub.
  {
    path: "/workbench",
    element: (
      <ResourceHub tab="workbench">
        <WorkbenchPage />
      </ResourceHub>
    ),
  },
  {
    path: "/workbench/terminal",
    element: (
      <ResourceHub tab="workbench">
        <WorkbenchPage />
      </ResourceHub>
    ),
  },
  {
    path: "/workbench/browser",
    element: (
      <ResourceHub tab="workbench">
        <WorkbenchPage />
      </ResourceHub>
    ),
  },
  {
    path: "/workbench/cloud",
    element: (
      <ResourceHub tab="workbench">
        <WorkbenchPage />
      </ResourceHub>
    ),
  },
  {
    path: "/terminal",
    element: <RedirectPreserveSearch to="/workbench/terminal" />,
  },
  {
    path: "/remote-browser",
    element: <RedirectPreserveSearch to="/workbench/browser" />,
  },
  { path: "/remote-desktop", element: remoteDesktopRouteElement },
  { path: "/remote-desktop/desktop", element: remoteDesktopRouteElement },
  { path: "/remote-desktop/phone", element: remoteDesktopRouteElement },
  { path: "/remote-desktop/phone/screen", element: remoteDesktopRouteElement },
  { path: "/remote-desktop/phone/shell", element: remoteDesktopRouteElement },
  {
    path: "/remote-phone",
    element: <RedirectPreserveSearch to="/remote-desktop/phone" />,
  },
  {
    path: "/remote-android",
    element: <Navigate to="/remote-desktop/phone" replace />,
  },
  { path: "/subagents", element: <LegacyTabRedirect tab="subagents" /> },
  { path: "/mbti", element: <LegacyTabRedirect tab="mbti" /> },
  ...(AGENT_MEMORY_UI_ENABLED
    ? [{ path: "/memory", element: <LegacyTabRedirect tab="memory" /> }]
    : [{ path: "/memory", element: <Navigate to="/experts" replace /> }]),
  { path: "/workspace", element: <Navigate to="/experts" replace /> },

  // Settings
  { path: "/admin/models", element: <ModelsPage /> },

  // Admin (RequirePermission wrapper applied in MainLayout)
  { path: "/admin/users", element: <OctopAdminUsersPage /> },
  { path: "/admin/usage", element: <AdminUsagePage /> },
  {
    path: "/admin/sso",
    element: <Navigate to="/admin/users?tab=oidc" replace />,
  },
  {
    path: "/admin/shared-models",
    element: <Navigate to="/admin/models" replace />,
  },
  { path: "/models", element: <Navigate to="/admin/models" replace /> },
  { path: "/admin/backend", element: <AdminStoragePage /> },
  {
    path: "/admin/audit",
    element: <Navigate to="/admin/security?tab=audit" replace />,
  },
  { path: "/admin/agents", element: <Navigate to="/admin/users" replace /> },
  { path: "/admin/plugins", element: <AdminPluginsPage /> },
  { path: "/admin/advanced", element: <AdvancedSettingsPage /> },
  { path: "/admin/security", element: <AdminSecurityPage /> },
  {
    path: "/admin/voice",
    element: <Navigate to="/admin/models?tab=voice" replace />,
  },
  {
    path: "/admin/updates",
    element: <Navigate to="/admin/advanced?tab=updates" replace />,
  },

  // Legacy redirects — keeps old bookmarks working
  { path: "/admin/storage", element: <Navigate to="/admin/backend" replace /> },
  { path: "/orca/cron", element: <Navigate to="/tasks" replace /> },
  { path: "/orca/channels", element: <Navigate to="/channels" replace /> },
  {
    path: "/orca/admin/users",
    element: <Navigate to="/admin/users" replace />,
  },
  {
    path: "/orca/admin/audit",
    element: <Navigate to="/admin/security?tab=audit" replace />,
  },
  { path: "/octop/cron", element: <Navigate to="/tasks" replace /> },
  { path: "/octop/channels", element: <Navigate to="/channels" replace /> },
  {
    path: "/octop/admin/users",
    element: <Navigate to="/admin/users" replace />,
  },
  {
    path: "/octop/admin/audit",
    element: <Navigate to="/admin/security?tab=audit" replace />,
  },
  {
    path: "/advanced-settings",
    element: <Navigate to="/admin/advanced" replace />,
  },
  { path: "/environments", element: <Navigate to="/admin/advanced" replace /> },
  { path: "/agent-config", element: <LegacyTabRedirect tab="settings" /> },
  {
    path: "/updates",
    element: <Navigate to="/admin/advanced?tab=updates" replace />,
  },
  {
    path: "/plugins",
    element: <Navigate to="/admin/plugins" replace />,
  },
  { path: "/sessions", element: <Navigate to="/chat" replace /> },
  { path: "/cron-jobs", element: <Navigate to="/tasks" replace /> },

  // Misc
  { path: "/pwa-debug", element: <PwaDebugPage /> },
  { path: "/", element: <Navigate to="/chat" replace /> },
  { path: "*", element: <NotFoundPage /> },
];
