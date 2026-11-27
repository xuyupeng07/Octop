import type { ReactNode } from "react";
import { Segmented } from "antd";
import AgentSelector from "../components/AgentSelector";
import RemoteDisconnectBanner from "../components/RemoteDisconnectBanner";
import { useAgent } from "../context/AgentContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { DESKTOP_NO_DRAG_CLASS } from "../utils/desktopChrome";
import { useEmbeddedInResourceHub } from "./resourceHubContext";
import styles from "./PageShell.module.less";

/** One option for URL-synced path tabs (Workbench / Personalization). */
export interface PathTabOption {
  value: string;
  label: string;
  icon: ReactNode;
}

export interface PathTabsConfig {
  value: string;
  options: PathTabOption[];
  onChange: (value: string | number) => void;
}

interface PageShellProps {
  /** @deprecated Page titles are no longer rendered; kept for call-site compatibility. */
  title?: string;
  /** @deprecated Page subtitles are no longer rendered. */
  subtitle?: string;
  /** Right-aligned action buttons; rendered as a compact row inside the content card. */
  actions?: React.ReactNode;
  /**
   * Path tabs shared by Workbench / Personalization:
   * desktop → title-row actions; mobile → full-width bar above content.
   */
  pathTabs?: PathTabsConfig;
  /** Render agent picker below the title row, outside the scrollable content card. */
  agentScoped?: boolean;
  /** Include team hosts in the agent picker (memory / channels). */
  showTeams?: boolean;
  /** Omit managed experts from the agent picker (tools / plugins / MBTI). */
  hideManaged?: boolean;
  /**
   * Secondary tab bar pinned at the top of the content card, below the page
   * title (e.g. 我的技能 / 发现技能 inside the skills page).
   */
  headerTabs?: ReactNode;
  /** Content pinned above the tab bar inside the content card (detail header). */
  header?: ReactNode;
  /** When true, the content area does not scroll; children fill remaining height. */
  fill?: boolean;
  children: React.ReactNode;
}

function PathTabsSegmented({
  pathTabs,
  isMobile,
}: {
  pathTabs: PathTabsConfig;
  isMobile: boolean;
}) {
  return (
    <Segmented
      size={isMobile ? "small" : "middle"}
      value={pathTabs.value}
      block={isMobile}
      className={isMobile ? styles.pathTabsMobileSegmented : undefined}
      onChange={pathTabs.onChange}
      options={pathTabs.options.map((opt) => ({
        value: opt.value,
        label: isMobile ? (
          opt.label
        ) : (
          <span className={styles.pathTabLabel}>
            {opt.icon}
            {opt.label}
          </span>
        ),
      }))}
    />
  );
}

/**
 * Universal page wrapper for every non-fullscreen, non-Chat page.
 *
 * Visual contract:
 *  - No page title / subtitle: the content card starts right under the top
 *    edge (the app header already names the page context)
 *  - Optional agent bar (`agentScoped`): above the content card
 *  - Content: colorBgContainer background, 24px padding, 8px radius
 *  - Only the content area scrolls internally
 *  - `actions`: right-aligned row pinned at the top of the content card
 *  - `pathTabs`: desktop in the actions row; mobile full-width bar in content
 *
 * Tabbed helpers: `PageShell.FillTabs` (Ant Tabs) and `PageShell.Tabbed`
 * (custom tab bar) pin the tab chrome and scroll only the body on desktop.
 */
function PageShell({
  actions,
  pathTabs,
  agentScoped,
  showTeams,
  hideManaged,
  fill,
  header,
  headerTabs,
  children,
}: PageShellProps) {
  const isMobile = useIsMobile();
  const { activeAgent } = useAgent();
  const embedded = useEmbeddedInResourceHub();
  const outerPad = isMobile ? 12 : 32;
  const outerPadTop = isMobile ? 12 : 16;
  const contentPad = isMobile ? 12 : 24;
  /** Fill layout, or mobile path-tabs that must stay pinned above the body. */
  const pinBody = Boolean(fill || (isMobile && pathTabs));
  /**
   * iOS PWA home-indicator band. When the content area scrolls, the inset
   * belongs at the end of the scrollport so it is only spent once the user
   * reaches the bottom; a fixed outer pad would waste it on every screen.
   * Pinned bodies cannot scroll clear of the indicator, so they keep it
   * outside the card.
   */
  const safeBottom = "env(safe-area-inset-bottom, 0px)";
  const outerPadBottom = pinBody
    ? `calc(${outerPad}px + ${safeBottom})`
    : `${outerPad}px`;

  const contentActions =
    !isMobile && pathTabs ? (
      <>
        <PathTabsSegmented pathTabs={pathTabs} isMobile={false} />
        {actions}
      </>
    ) : (
      actions
    );

  const headerNode = header ? (
    <div className={styles.pageHeader}>{header}</div>
  ) : null;

  const headerTabsNode = headerTabs ? (
    <div className={styles.headerTabs}>{headerTabs}</div>
  ) : null;

  const contentCardStyle = {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    background: "var(--fn-bg-container, var(--fn-bg-elevated))",
    borderRadius: 8,
    padding: contentPad,
    // Mobile: never create a page-level horizontal scrollbar; wide tables
    // scroll via antd scroll.x inside their own wrapper.
    overflowX: pinBody || isMobile ? "hidden" : "auto",
    overflowY: pinBody ? "hidden" : "auto",
    display: pinBody ? "flex" : undefined,
    flexDirection: pinBody ? "column" : undefined,
  } as const;

  /**
   * Embedded in `ResourceHub`: the hub owns the section tabs + outer padding,
   * so only the agent bar (when `agentScoped`) and the content card are painted
   * here.
   */
  if (embedded) {
    return (
      <div className={styles.embedded}>
        {agentScoped && (
          <div className={styles.agentBar}>
            <AgentSelector showTeams={showTeams} hideManaged={hideManaged} />
          </div>
        )}
        {isMobile && pathTabs && (
          <div className={styles.pathTabsMobile}>
            <PathTabsSegmented pathTabs={pathTabs} isMobile />
          </div>
        )}
        <div className={DESKTOP_NO_DRAG_CLASS} style={contentCardStyle}>
          {contentActions ? (
            <div className={styles.pageActions}>{contentActions}</div>
          ) : null}
          {headerNode}
          {headerTabsNode}
          {agentScoped && activeAgent?.bridge_disconnected ? (
            <RemoteDisconnectBanner
              connectionName={activeAgent.bridge_connection_name}
              inbound={Boolean(activeAgent.bridge_inbound)}
            />
          ) : null}
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        padding: `${outerPadTop}px ${outerPad}px ${outerPadBottom}`,
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      {agentScoped && (
        <div className={styles.agentBar}>
          <AgentSelector showTeams={showTeams} hideManaged={hideManaged} />
        </div>
      )}

      {/* Content — scrolls internally. Tighter side padding on mobile so
         tabbed pages get more usable horizontal space. Path tabs on mobile
         pin above the body (same chrome as Workbench / Personalization). */}
      <div
        className={DESKTOP_NO_DRAG_CLASS}
        style={{
          ...contentCardStyle,
          paddingBottom: pinBody
            ? contentPad
            : `calc(${contentPad}px + ${safeBottom})`,
        }}
      >
        {contentActions ? (
          <div className={styles.pageActions}>{contentActions}</div>
        ) : null}
        {isMobile && pathTabs && (
          <div className={styles.pathTabsMobile}>
            <PathTabsSegmented pathTabs={pathTabs} isMobile />
          </div>
        )}
        {headerNode}
        {headerTabsNode}
        {agentScoped && activeAgent?.bridge_disconnected ? (
          <RemoteDisconnectBanner
            connectionName={activeAgent.bridge_connection_name}
            inbound={Boolean(activeAgent.bridge_inbound)}
          />
        ) : null}
        {children}
      </div>
    </div>
  );
}

type TabbedShellProps = Omit<PageShellProps, "fill" | "children"> & {
  children: ReactNode;
};

/** Ant Design Tabs: pin nav, scroll only the active pane (desktop). */
function PageShellFillTabs({ children, ...shell }: TabbedShellProps) {
  const isMobile = useIsMobile();
  return (
    <PageShell {...shell} fill={!isMobile}>
      <div className={styles.fillTabs}>{children}</div>
    </PageShell>
  );
}

type PageShellTabbedProps = TabbedShellProps & {
  /** Custom tab bar rendered above the scrollable body. */
  tabBar: ReactNode;
};

/** Custom tab bar + scrollable body (desktop pins the bar). */
function PageShellTabbed({ tabBar, children, ...shell }: PageShellTabbedProps) {
  const isMobile = useIsMobile();
  return (
    <PageShell {...shell} fill={!isMobile}>
      <div className={styles.tabbed}>
        {tabBar}
        <div className={styles.tabbedBody}>{children}</div>
      </div>
    </PageShell>
  );
}

PageShell.FillTabs = PageShellFillTabs;
PageShell.Tabbed = PageShellTabbed;

export default PageShell;
export { styles as pageShellStyles };
export type { PageShellProps };
