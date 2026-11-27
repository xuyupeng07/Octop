import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Tooltip } from "antd";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import AvatarDropdown from "../components/AvatarDropdown";
import SmoothCollapse from "../components/SmoothCollapse";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import cx from "classnames";
import { useTheme } from "../context/ThemeContext";
import { useLayoutMode } from "../context/LayoutModeContext";
import { useDesktopChromeStyle } from "../hooks/useDesktopChrome";
import { useUserRole } from "../hooks/useUserRole";
import { useCurrentUser, useSetCurrentUser } from "../hooks/useCurrentUser";
import { useUpdateStatus } from "../hooks/useUpdateStatus";
import { prefetchRoute } from "../routes/prefetch";
import { useServerCapabilities } from "../hooks/useServerCapabilities";
import {
  EXPAND_CHAT_RAIL_EVENT,
  NEW_CHAT_EVENT,
} from "../pages/Chat/chatRailEvents";
import {
  CHAT_HISTORY_RAIL_ID,
  OPEN_NAV_RECORDS_EVENT,
  isChatPath,
} from "./chatHistoryRail";
import type { MinimalNavPane } from "./layoutModeStorage";
import MinimalRecordsHost from "./MinimalRecordsHost";
import SidebarCollapsedIconNav from "./SidebarCollapsedIconNav";
import SidebarMinimalPaneToggle from "./SidebarMinimalPaneToggle";
import {
  isMacPlatform,
  railShortcutAria,
  railShortcutLabel,
} from "../utils/railShortcuts";
import { preferencesApi } from "../api/modules/preferences";
import { publicUrl } from "../utils/publicUrl";
import {
  COLLAPSED_WIDTH,
  EXPANDED_WIDTH,
  buildNavSections,
  navSectionLabel,
  type NavItem,
  type NavSection,
} from "./sidebarNav";
import { sectionsFromLayout, type SidebarNavLayout } from "./sidebarNavLayout";
import SidebarNavCustomizer from "./SidebarNavCustomizer";
import OnboardingGuide from "../components/OnboardingGuide";
import styles from "./Sidebar.module.less";
import { typeSize } from "../utils/mobileTypeScale";

const NAV_GROUPS_STORAGE_KEY = "octop:sidebar-nav-groups";
const LEGACY_COLLAPSED_GROUP_IDS: Record<string, string> = {
  "nav.settings": "settings",
  "nav.control": "control",
  "nav.admin": "admin",
};

function loadCollapsedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(NAV_GROUPS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(
        parsed
          .filter((x): x is string => typeof x === "string")
          .map((id) => LEGACY_COLLAPSED_GROUP_IDS[id] ?? id),
      );
    }
  } catch {
    /* ignore */
  }
  return new Set();
}

function saveCollapsedGroups(collapsed: Set<string>) {
  try {
    localStorage.setItem(
      NAV_GROUPS_STORAGE_KEY,
      JSON.stringify([...collapsed]),
    );
  } catch {
    /* ignore */
  }
}

function useNavGroupCollapse(navSections: NavSection[], selectedKey: string) {
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() =>
    loadCollapsedGroups(),
  );
  const activeGroupId = navSections.find(
    (section) =>
      section.id && section.items.some((item) => item.key === selectedKey),
  )?.id;

  const toggleGroup = useCallback((groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      saveCollapsedGroups(next);
      return next;
    });
  }, []);

  const isGroupCollapsed = useCallback(
    (groupId: string) => collapsedGroups.has(groupId),
    [collapsedGroups],
  );

  useEffect(() => {
    if (!activeGroupId) return;
    setCollapsedGroups((prev) => {
      if (!prev.has(activeGroupId)) return prev;
      const next = new Set(prev);
      next.delete(activeGroupId);
      saveCollapsedGroups(next);
      return next;
    });
  }, [activeGroupId, selectedKey]);

  return { toggleGroup, isGroupCollapsed };
}

interface SidebarProps {
  selectedKey: string;
  collapsed: boolean;
  onToggle: () => void;
  /** Desktop brand-row fold. Falls back to `onToggle`. */
  onNavFold?: () => void;
  isMobile?: boolean;
  /** Desktop expanded rail width. Falls back to `EXPANDED_WIDTH`. */
  railWidth?: number;
  /** Desktop rail element, so the seam can resize it during a drag. */
  railRef?: RefObject<HTMLDivElement>;
  /** True while the seam is dragged: suppresses the width transition. */
  isRailResizing?: boolean;
}

function NavItemButton({
  item,
  active,
  isMobile,
  onNavigate,
  role,
  hasUpdate,
  t,
}: {
  item: NavItem;
  active: boolean;
  isMobile?: boolean;
  onNavigate: (path: string) => void;
  role: string | null;
  hasUpdate: boolean;
  t: TFunction<"translation", undefined>;
}) {
  return (
    <div
      className={styles.navItemRow}
      data-nav-key={item.key}
      style={{
        background: active ? "var(--fn-sidebar-item-active-bg)" : "transparent",
      }}
      onMouseEnter={(e) => {
        prefetchRoute(item.path);
        if (!active) {
          e.currentTarget.style.background = "var(--fn-sidebar-item-hover)";
        }
      }}
      onMouseLeave={(e) => {
        if (!active) {
          e.currentTarget.style.background = "transparent";
        }
      }}
    >
      <button
        type="button"
        className={styles.navItemMain}
        onClick={() => onNavigate(item.path)}
        style={{
          color: active
            ? "var(--fn-sidebar-item-active-text)"
            : "var(--fn-text-secondary)",
          fontSize: typeSize(14, isMobile),
          fontWeight: 400,
          paddingRight: 12,
        }}
      >
        <span
          style={{
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            color: active
              ? "var(--fn-sidebar-item-active-text)"
              : "var(--fn-text-tertiary)",
          }}
        >
          {item.icon}
        </span>
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            display: "flex",
            alignItems: "center",
            gap: 6,
            minWidth: 0,
          }}
        >
          {t(item.labelKey)}
          {item.key === "admin-advanced" && role === "admin" && hasUpdate ? (
            <span className={styles.navUpdateBadge}>
              {t("nav.newVersionBadge", "有新版本")}
            </span>
          ) : null}
          {item.badge && (
            <span
              className="nav-badge-new"
              style={{
                fontSize: typeSize(9, isMobile),
                fontWeight: 600,
                padding: "1px 4px",
                borderRadius: "2px",
                whiteSpace: "nowrap",
                flexShrink: 0,
                textTransform: "uppercase",
                lineHeight: 1.2,
                letterSpacing: "0.5px",
              }}
            >
              {item.badge}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

function NavList({
  sections,
  selectedKey,
  onNavigate,
  isMobile,
  isGroupCollapsed,
  toggleGroup,
  sectionFilter = "all",
  /** Group ids whose headers are omitted (items still render). */
  hideHeaderIds,
}: {
  sections: NavSection[];
  selectedKey: string;
  onNavigate: (path: string) => void;
  isMobile?: boolean;
  isGroupCollapsed: (groupId: string) => boolean;
  toggleGroup: (groupId: string) => void;
  /** all = classic; primary = ungrouped; grouped = named groups */
  sectionFilter?: "all" | "primary" | "grouped";
  hideHeaderIds?: ReadonlySet<string>;
}) {
  const { t } = useTranslation();
  const role = useUserRole();
  const { hasUpdate } = useUpdateStatus();
  const navSections = sections.filter((section) => {
    if (sectionFilter === "primary") return !section.id;
    if (sectionFilter === "grouped") return Boolean(section.id);
    return true;
  });

  const MOBILE_HIDDEN_KEYS = new Set<string>();

  return (
    <div
      style={{
        padding:
          sectionFilter === "grouped"
            ? "0 12px 8px"
            : sectionFilter === "primary"
            ? "8px 12px 0"
            : "8px 12px",
      }}
    >
      {navSections.map((section, sectionIndex) => {
        const visibleItems = isMobile
          ? section.items.filter((item) => !MOBILE_HIDDEN_KEYS.has(item.key))
          : section.items;
        if (visibleItems.length === 0) return null;

        const sectionKey = section.id ?? `flat-${sectionIndex}`;
        const hideHeader = Boolean(
          section.id && hideHeaderIds?.has(section.id),
        );
        const isFlat = !section.id || hideHeader;
        const groupCollapsed = section.id
          ? isGroupCollapsed(section.id)
          : false;

        if (isFlat) {
          return (
            <div key={sectionKey} className={styles.navGroup}>
              <div className={styles.navGroupItems}>
                {visibleItems.map((item) => (
                  <NavItemButton
                    key={item.key}
                    item={item}
                    active={selectedKey === item.key}
                    isMobile={isMobile}
                    onNavigate={onNavigate}
                    role={role}
                    hasUpdate={hasUpdate}
                    t={t}
                  />
                ))}
              </div>
            </div>
          );
        }

        return (
          <div key={sectionKey} className={styles.navGroup}>
            <button
              type="button"
              className={styles.navGroupHeader}
              onClick={() => toggleGroup(section.id!)}
              aria-expanded={!groupCollapsed}
            >
              <span className={styles.navGroupLabel}>
                {navSectionLabel(section, t)}
              </span>
              <ChevronDown
                size={12}
                strokeWidth={2}
                className={cx(
                  styles.navGroupChevron,
                  groupCollapsed && styles.navGroupChevronFolded,
                )}
                aria-hidden
              />
            </button>

            <SmoothCollapse
              open={!groupCollapsed}
              innerClassName={styles.navGroupItems}
            >
              {visibleItems.map((item) => (
                <NavItemButton
                  key={item.key}
                  item={item}
                  active={selectedKey === item.key}
                  isMobile={isMobile}
                  onNavigate={onNavigate}
                  role={role}
                  hasUpdate={hasUpdate}
                  t={t}
                />
              ))}
            </SmoothCollapse>
          </div>
        );
      })}
    </div>
  );
}

export default function Sidebar({
  selectedKey,
  collapsed,
  onToggle,
  onNavFold,
  isMobile,
  railWidth,
  railRef,
  isRailResizing,
}: SidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const role = useUserRole();
  const user = useCurrentUser();
  const setUser = useSetCurrentUser();
  const { hasUpdate } = useUpdateStatus();
  const { mobileEnabled, remoteDesktopEnabled, agentCollabEnabled } =
    useServerCapabilities();
  const { layoutMode, minimalPane, setMinimalPane } = useLayoutMode();
  const isMinimal = layoutMode === "minimal";
  const onChatPath = isChatPath(location.pathname);
  const catalog = useMemo(
    () =>
      buildNavSections(user, {
        mobileEnabled,
        remoteDesktopEnabled,
        agentCollabEnabled,
      }),
    [user, mobileEnabled, remoteDesktopEnabled, agentCollabEnabled],
  );
  const [savedLayout, setSavedLayout] = useState<SidebarNavLayout | null>(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const onboardingChecked = useRef(false);
  const navSections = useMemo(
    () => sectionsFromLayout(catalog, savedLayout),
    [catalog, savedLayout],
  );
  const { toggleGroup, isGroupCollapsed } = useNavGroupCollapse(
    navSections,
    selectedKey,
  );

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void preferencesApi
      .get()
      .then((prefs) => {
        if (cancelled) return;
        setSavedLayout(prefs.sidebar_nav ?? null);
        // Open the welcome guide once per session for users who have not
        // finished or skipped it yet.
        if (!onboardingChecked.current) {
          onboardingChecked.current = true;
          if (!prefs.onboarding_completed) setOnboardingOpen(true);
        }
      })
      .catch(() => {
        /* keep the default nav */
      });
    return () => {
      cancelled = true;
    };
  }, [user]);
  const isRailCollapsed = collapsed && !isMobile;
  // Expanded rail width is user-resizable; collapsed stays a fixed icon rail.
  const railPx = isRailCollapsed
    ? COLLAPSED_WIDTH
    : railWidth ?? EXPANDED_WIDTH;
  const desktopChrome = useDesktopChromeStyle();
  // macOS traffic lights sit above the brand; Windows already has its own
  // caption row, so the logo starts at the top of the rail.
  const reserveTrafficLightBand = desktopChrome === "mac";
  const wordmarkSrc = isDark
    ? publicUrl("logo_horizontal_white.png")
    : publicUrl("logo_horizontal_dark.png");

  const selectMinimalPane = useCallback(
    (pane: MinimalNavPane, opts?: { expand?: boolean }) => {
      setMinimalPane(pane);
      if (opts?.expand && collapsed) {
        onToggle();
      }
    },
    [collapsed, onToggle, setMinimalPane],
  );

  // Pane choice is user-controlled; do not flip 记录/设置 when the route changes.
  // Both records-open events map to the same pane switch in minimal mode.
  useEffect(() => {
    if (!isMinimal) return;
    const handler = () => {
      selectMinimalPane("records", { expand: true });
    };
    window.addEventListener(OPEN_NAV_RECORDS_EVENT, handler);
    window.addEventListener(EXPAND_CHAT_RAIL_EVENT, handler);
    return () => {
      window.removeEventListener(OPEN_NAV_RECORDS_EVENT, handler);
      window.removeEventListener(EXPAND_CHAT_RAIL_EVENT, handler);
    };
  }, [isMinimal, selectMinimalPane]);

  const handleNavigate = (path: string) => {
    // The chat entry is a "new task" action: a chat URL without a thread id is
    // the blank new-task view, so `/chat` never restores the latest thread.
    // Inside /chat the mounted page owns the reset of model/browser-tool state.
    if (path === "/chat") {
      if (isChatPath(location.pathname)) {
        window.dispatchEvent(new Event(NEW_CHAT_EVENT));
      } else {
        navigate("/chat");
      }
      if (isMobile) onToggle();
      return;
    }
    navigate(path);
    if (isMobile) onToggle();
  };

  const brandInner = (
    <>
      <img
        src={isRailCollapsed ? publicUrl("logo_mark.png") : wordmarkSrc}
        alt="品誉 AI 专家团"
        className={isRailCollapsed ? styles.brandMarkCollapsed : undefined}
        style={{
          // 42px keeps the wordmark (~148px wide, 3.52:1) inside the brand
          // row even at the 200px minimum rail width next to the fold control.
          height: isRailCollapsed ? 26 : 42,
          width: "auto",
          maxWidth: isRailCollapsed ? 36 : 160,
          objectFit: "contain",
          display: "block",
          flexShrink: 0,
        }}
      />
    </>
  );

  const userFooter = (
    <div
      className={styles.sidebarUser}
      style={{
        flexShrink: 0,
        // Collapsed avatar is centered, so its left gap is half the leftover
        // rail width. The same gap sits under it. 30px is `.accountAvatar`.
        padding: isRailCollapsed
          ? `4px 0 calc((max(${COLLAPSED_WIDTH}px, var(--window-controls-inset-start, 0px)) - 30px) / 2)`
          : "4px 8px",
        display: "flex",
        justifyContent: isRailCollapsed ? "center" : "stretch",
      }}
    >
      <AvatarDropdown
        user={user}
        onUserChange={setUser}
        placement="sidebar"
        compact={isRailCollapsed}
        onBeforeOpenSettings={isMobile && !collapsed ? onToggle : undefined}
        onCustomizeNav={() => setCustomizerOpen(true)}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />
    </div>
  );

  const customizer = (
    <SidebarNavCustomizer
      open={customizerOpen}
      catalog={catalog}
      layout={savedLayout}
      onClose={() => setCustomizerOpen(false)}
      onSaved={setSavedLayout}
    />
  );

  const onboarding = (
    <OnboardingGuide
      open={onboardingOpen}
      onClose={() => setOnboardingOpen(false)}
    />
  );

  const primaryItems = navSections.find((section) => !section.id)?.items ?? [];
  const namedSections = navSections.filter((section) => section.id);
  const firstNamed = namedSections[0];
  const settingsPaneLabel = firstNamed ? navSectionLabel(firstNamed, t) : null;
  const groupedItems = namedSections.flatMap((section) =>
    section.id && isGroupCollapsed(section.id) ? [] : section.items,
  );

  useEffect(() => {
    if (isMinimal && !settingsPaneLabel && minimalPane === "settings") {
      setMinimalPane("records");
    }
  }, [isMinimal, settingsPaneLabel, minimalPane, setMinimalPane]);

  const paneToggle = settingsPaneLabel ? (
    <SidebarMinimalPaneToggle
      settingsLabel={settingsPaneLabel}
      minimalPane={minimalPane}
      collapsed={isRailCollapsed}
      onSelect={selectMinimalPane}
    />
  ) : null;

  const classicNavBody = isRailCollapsed ? (
    <SidebarCollapsedIconNav
      items={navSections.flatMap((section) => {
        if (section.id && isGroupCollapsed(section.id)) {
          return [];
        }
        return section.items;
      })}
      selectedKey={selectedKey}
      onNavigate={handleNavigate}
      role={role}
      hasUpdate={hasUpdate}
      t={t}
    />
  ) : (
    <NavList
      sections={navSections}
      selectedKey={selectedKey}
      onNavigate={handleNavigate}
      isMobile={isMobile}
      isGroupCollapsed={isGroupCollapsed}
      toggleGroup={toggleGroup}
    />
  );

  const minimalNavBody = (
    <div className={styles.minimalNavBody}>
      {isRailCollapsed ? (
        <div style={{ flexShrink: 0 }}>
          <SidebarCollapsedIconNav
            items={primaryItems}
            selectedKey={selectedKey}
            onNavigate={handleNavigate}
            role={role}
            hasUpdate={hasUpdate}
            t={t}
          />
          {paneToggle}
          {minimalPane === "settings" ? (
            <SidebarCollapsedIconNav
              items={groupedItems}
              selectedKey={selectedKey}
              onNavigate={handleNavigate}
              role={role}
              hasUpdate={hasUpdate}
              t={t}
            />
          ) : null}
        </div>
      ) : (
        <>
          <div className={styles.minimalPrimaryBlock}>
            <NavList
              sections={navSections}
              selectedKey={selectedKey}
              onNavigate={handleNavigate}
              isMobile={isMobile}
              isGroupCollapsed={isGroupCollapsed}
              toggleGroup={toggleGroup}
              sectionFilter="primary"
            />
            {paneToggle}
          </div>
          <div
            className={styles.minimalSettingsPane}
            hidden={minimalPane !== "settings"}
          >
            <NavList
              sections={navSections}
              selectedKey={selectedKey}
              onNavigate={handleNavigate}
              isMobile={isMobile}
              isGroupCollapsed={isGroupCollapsed}
              toggleGroup={toggleGroup}
              sectionFilter="grouped"
              hideHeaderIds={
                firstNamed?.id ? new Set([firstNamed.id]) : undefined
              }
            />
          </div>
        </>
      )}
      {/*
        Chat route: empty mount point — Chat portals live sessions here.
        Other routes: MinimalRecordsHost keeps expert/session nav available.
      */}
      <div
        id={CHAT_HISTORY_RAIL_ID}
        className={styles.minimalRecordsPane}
        hidden={isRailCollapsed || minimalPane !== "records"}
      >
        {!onChatPath ? <MinimalRecordsHost /> : null}
      </div>
    </div>
  );

  const navScrollBody = isMinimal ? minimalNavBody : classicNavBody;

  // Mobile: fixed overlay drawer
  if (isMobile) {
    return (
      <div
        className={styles.mobileDrawer}
        style={{
          position: "fixed",
          top: 0,
          bottom: 0,
          left: 0,
          height: "auto",
          width: EXPANDED_WIDTH,
          boxSizing: "border-box",
          paddingLeft: "env(safe-area-inset-left, 0px)",
          background: "var(--fn-sidebar-bg)",
          borderRight: "1px solid var(--fn-sidebar-border)",
          zIndex: 100,
          display: "flex",
          flexDirection: "column",
          transform: collapsed ? "translateX(-100%)" : "translateX(0)",
          transition: "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
          boxShadow: collapsed ? "none" : "4px 0 20px rgba(0,0,0,0.10)",
        }}
      >
        <div
          style={{
            // Match Header: iOS PWA draws under the status bar (#664).
            height: "calc(56px + env(safe-area-inset-top, 0px))",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "env(safe-area-inset-top, 0px) 12px 0 16px",
            boxSizing: "border-box",
            flexShrink: 0,
            gap: 8,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              minWidth: 0,
              flex: 1,
            }}
          >
            {brandInner}
          </div>
          <Tooltip title={t("nav.collapseSidebar")} placement="right">
            <button
              type="button"
              onClick={onToggle}
              aria-label={t("nav.collapseSidebar")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                border: "none",
                borderRadius: "var(--fn-radius-md)",
                background: "transparent",
                color: "var(--fn-text-tertiary)",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          </Tooltip>
        </div>

        <div
          style={{
            flex: 1,
            overflow:
              isMinimal && minimalPane === "records" ? "hidden" : "auto",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {navScrollBody}
        </div>

        <div
          style={{
            paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          {userFooter}
          {customizer}
          {onboarding}
        </div>
      </div>
    );
  }

  const navFoldLabel = t(
    collapsed ? "layout.expandNav" : "layout.collapseNav",
    collapsed ? "展开导航栏" : "收起导航栏",
  );
  const navFoldHint = `${navFoldLabel} (${railShortcutLabel(
    "toggle-nav",
    isMacPlatform(),
  )})`;
  const navFoldButton = !isRailCollapsed ? (
    <Tooltip title={navFoldHint} placement="right">
      <button
        type="button"
        className={styles.navFold}
        onClick={onNavFold ?? onToggle}
        aria-expanded={!collapsed}
        aria-label={navFoldLabel}
        aria-keyshortcuts={railShortcutAria("toggle-nav")}
      >
        <PanelLeftClose size={16} strokeWidth={1.8} aria-hidden />
      </button>
    </Tooltip>
  ) : null;

  // Collapsed rail: the mark doubles as the expand control, so the one
  // element that is always visible also reveals how to reopen the rail.
  // Hover/focus swaps the logo for the panel-left-open glyph.
  const collapsedBrand = (
    <Tooltip title={navFoldHint} placement="right">
      <button
        type="button"
        className={styles.brandExpand}
        onClick={onNavFold ?? onToggle}
        aria-label={navFoldLabel}
        aria-expanded={false}
        aria-keyshortcuts={railShortcutAria("toggle-nav")}
      >
        {brandInner}
        <PanelLeftOpen size={16} strokeWidth={1.8} aria-hidden />
      </button>
    </Tooltip>
  );

  // Desktop: custom sidebar with icon-only collapsed mode.
  // Expanded: fold control sits at the end of the brand row.
  // Collapsed: the brand mark is itself the expand control; the seam's center
  // chevron remains as a second target.
  return (
    <div className={styles.navRailHost}>
      <div
        ref={railRef}
        className={styles.navRail}
        style={{
          width: railPx,
          // On macOS the collapsed rail is the traffic-light column.
          // Icons, logo and footer center on it; the shell centers the
          // lights on the same line. While the user drags, the floor is
          // dropped so the rail can follow the pointer inward.
          minWidth: isRailResizing
            ? 0
            : `max(${railPx}px, var(--window-controls-inset-start, 0px))`,
          background: "var(--fn-sidebar-bg)",
          borderRight: "none",
          transition: isRailResizing
            ? "none"
            : "width 0.25s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          alignSelf: "stretch",
          minHeight: 0,
        }}
      >
        {/* macOS only: room for the traffic lights. Windows caption is a
            separate full-width row above the shell, so no blank here. */}
        {reserveTrafficLightBand ? (
          <div className={styles.navChrome} aria-hidden />
        ) : null}
        <div
          className={cx(
            styles.brandRow,
            isRailCollapsed && styles.brandRowCollapsed,
          )}
        >
          {isRailCollapsed ? collapsedBrand : brandInner}
          {navFoldButton}
        </div>
        <div
          className={isRailCollapsed ? styles.navScrollCollapsed : undefined}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY:
              isMinimal && minimalPane === "records" ? "hidden" : "auto",
            overflowX: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {navScrollBody}
        </div>

        {userFooter}
        {customizer}
        {onboarding}
      </div>
    </div>
  );
}
