import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Database,
  GraduationCap,
  Link2,
  MonitorSmartphone,
  Package,
  Timer,
  type LucideIcon,
} from "lucide-react";
import cx from "classnames";

import TabBar from "../components/TabLabel/TabBar";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { useIsMobile } from "../hooks/useIsMobile";
import { navAllowed, type NavPermissionKey } from "../utils/permissions";
import { DESKTOP_NO_DRAG_CLASS } from "../utils/desktopChrome";
import { ResourceHubEmbeddedContext } from "./resourceHubContext";
import styles from "./ResourceHub.module.less";

/** Level-1 sections of the merged sidebar entry. */
export type ResourceHubTab =
  | "experts"
  | "skills"
  | "knowledge"
  | "tasks"
  | "connectors"
  | "workbench";

interface ResourceHubTabDef {
  key: ResourceHubTab;
  path: string;
  /** Sidebar nav key used for the tab label. */
  labelKey: string;
  icon: LucideIcon;
  /** Permission gate — mirrored by the route guards in `routes/index.tsx`. */
  navKey: NavPermissionKey;
}

/**
 * Tab order: 专家 → 技能包 → 知识库 → 自动化 → 连接器 → 浏览器与终端.
 * Routes keep their own URLs so existing links (chat citations, onboarding)
 * keep working; the tab bar is chrome only.
 */
export const RESOURCE_HUB_TABS: readonly ResourceHubTabDef[] = [
  {
    key: "experts",
    path: "/experts",
    labelKey: "nav.experts",
    icon: GraduationCap,
    navKey: "experts",
  },
  {
    key: "skills",
    path: "/skill-packages",
    labelKey: "nav.skillPackages",
    icon: Package,
    navKey: "skill-packages",
  },
  {
    key: "knowledge",
    path: "/knowledge-bases",
    labelKey: "nav.knowledgeBases",
    icon: Database,
    navKey: "knowledge-bases",
  },
  {
    key: "tasks",
    path: "/tasks",
    labelKey: "nav.tasks",
    icon: Timer,
    navKey: "tasks",
  },
  {
    key: "connectors",
    path: "/connectors",
    labelKey: "nav.connectors",
    icon: Link2,
    navKey: "connectors",
  },
  {
    key: "workbench",
    path: "/workbench",
    labelKey: "nav.browserTerminal",
    icon: MonitorSmartphone,
    navKey: "workbench",
  },
];

interface ResourceHubProps {
  /** Section rendered by the child page. */
  tab: ResourceHubTab;
  children: ReactNode;
}

/**
 * Shared chrome for the merged 专家 / 技能包 / 知识库 / 自动化 / 连接器 entry.
 *
 * Level 1 tabs live here, on the page background; each child page keeps its own
 * level 2 tabs inside the content card (see `PageShell` embedded mode).
 */
export default function ResourceHub({ tab, children }: ResourceHubProps) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const user = useCurrentUser();

  const visibleTabs = RESOURCE_HUB_TABS.filter((item) =>
    navAllowed(user, item.navKey),
  );
  const active =
    RESOURCE_HUB_TABS.find((item) => item.key === tab) ?? RESOURCE_HUB_TABS[0];
  const tabs = visibleTabs.length > 0 ? visibleTabs : [active];

  const outerPad = isMobile ? 12 : 32;
  const outerPadTop = isMobile ? 12 : 16;
  const safeBottom = "env(safe-area-inset-bottom, 0px)";

  return (
    <div
      className={styles.hub}
      style={{
        padding: `${outerPadTop}px ${outerPad}px calc(${outerPad}px + ${safeBottom})`,
      }}
    >
      <div className={styles.tabsRow}>
        <TabBar
          tabs={tabs.map((item) => ({
            key: item.key,
            labelKey: item.labelKey,
            icon: item.icon,
          }))}
          activeKey={active.key}
          onChange={(key) => {
            const next = RESOURCE_HUB_TABS.find((item) => item.key === key);
            if (next && next.key !== active.key) navigate(next.path);
          }}
        />
      </div>

      <div className={cx(DESKTOP_NO_DRAG_CLASS, styles.body)}>
        <ResourceHubEmbeddedContext.Provider value>
          {children}
        </ResourceHubEmbeddedContext.Provider>
      </div>
    </div>
  );
}
