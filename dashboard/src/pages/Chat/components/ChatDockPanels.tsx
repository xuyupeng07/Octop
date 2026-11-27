import { useEffect, useState, type HTMLAttributes } from "react";
import cx from "classnames";
import { useTranslation } from "react-i18next";

import type { PanelMode } from "../../../components/BrowserWorkspace";
import type { DisplayEnvironment } from "../../../api/types/browser";
import type { DockTab, DockTabId } from "../hooks/useChatDockPanel";
import styles from "../index.module.less";
import ChatDockPanel, { type ChatDockAddTabHandlers } from "./ChatDockPanel";
import RailEdgeControl from "../../../components/RailEdgeControl";

interface ChatDockPanelsProps {
  isMobile: boolean;
  dockOpen: boolean;
  dockMode: PanelMode;
  isResizing: boolean;
  panelSizes: { rightWidth: number; bottomHeight: number };
  agentId: string;
  filePaths: Array<string | { path: string; agentId?: string }>;
  agentNameById?: Record<string, string>;
  openTabs: DockTab[];
  activeTabId: DockTabId | null;
  onSelectTab: (id: DockTabId) => void;
  onCloseTab: (id: DockTabId) => void;
  onOpenFile: (path: string, agentId?: string | null) => void;
  browserEnvironment: DisplayEnvironment;
  bridgeConnectionId?: string | null;
  threadId?: string | null;
  isStreamingTurn?: boolean;
  onModeChange: (mode: PanelMode) => void;
  onClose: () => void;
  onResizeStart: (
    e: React.PointerEvent,
    direction: "horizontal" | "vertical",
  ) => void;
  /** ARIA / keyboard bindings for the right (width) resize handle. */
  rightResizeHandleProps?: HTMLAttributes<HTMLDivElement>;
  /** ARIA / keyboard bindings for the bottom (height) resize handle. */
  bottomResizeHandleProps?: HTMLAttributes<HTMLDivElement>;
  addTab?: ChatDockAddTabHandlers;
}

/**
 * Single chat dock host (file list / files / browser / terminal).
 *
 * One React tree for all layout modes so switching bottom ↔ right ↔ popup
 * does not remount TerminalPage / BrowserWorkspace. Placement is CSS/flex on
 * the chat page; popup geometry stays inside ChatDockPanelShell.
 *
 * Like Workbench keep-alive: once tabs exist, the panel stays mounted while
 * the dock is closed (width/height 0, inert) so sessions are reused.
 */
export default function ChatDockPanels({
  isMobile,
  dockOpen,
  dockMode,
  isResizing,
  panelSizes,
  agentId,
  filePaths,
  agentNameById,
  openTabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onOpenFile,
  browserEnvironment,
  bridgeConnectionId = null,
  threadId = null,
  isStreamingTurn = false,
  onModeChange,
  onClose,
  onResizeStart,
  rightResizeHandleProps,
  bottomResizeHandleProps,
  addTab,
}: ChatDockPanelsProps) {
  const { t } = useTranslation();
  const keepAlive = openTabs.length > 0;
  const visible = dockOpen && keepAlive;
  /**
   * Start folded for one frame when the dock first becomes visible so the
   * panel grows out of its edge instead of popping in at full size.
   */
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!visible) {
      setRevealed(false);
      return;
    }
    const frame = window.requestAnimationFrame(() => setRevealed(true));
    return () => window.cancelAnimationFrame(frame);
  }, [visible]);
  const expanded = visible && revealed;

  if (!keepAlive) {
    return null;
  }

  const effectiveMode: PanelMode =
    dockMode === "right" && isMobile ? "popup" : dockMode;

  const panel = (
    <ChatDockPanel
      mode={effectiveMode}
      onModeChange={onModeChange}
      onClose={onClose}
      style={
        effectiveMode === "bottom"
          ? {
              height: expanded ? panelSizes.bottomHeight : 0,
              minHeight: expanded ? undefined : 0,
            }
          : effectiveMode === "right"
          ? { width: expanded ? panelSizes.rightWidth : 0 }
          : undefined
      }
      inactive={!expanded}
      agentId={agentId}
      filePaths={filePaths}
      agentNameById={agentNameById}
      openTabs={openTabs}
      activeTabId={activeTabId}
      onSelectTab={onSelectTab}
      onCloseTab={onCloseTab}
      onOpenFile={onOpenFile}
      browserEnvironment={browserEnvironment}
      bridgeConnectionId={bridgeConnectionId}
      threadId={threadId}
      isStreamingTurn={isStreamingTurn}
      surfaceVisible={visible}
      addTab={addTab}
    />
  );

  const showBottomResizer = visible && effectiveMode === "bottom";
  const showSideResizer = visible && effectiveMode === "right" && !isMobile;

  return (
    <>
      {showBottomResizer && (
        <div
          {...bottomResizeHandleProps}
          className={cx(
            styles.panelResizer,
            styles.vertical,
            isResizing && styles.resizerActive,
          )}
          aria-label={t("chat.resizeDockHeight", "调整底部面板高度")}
          onPointerDown={(e) => onResizeStart(e, "vertical")}
        >
          <div className={styles.resizerHandle} />
        </div>
      )}

      {showSideResizer && (
        <div className={styles.dockSeam} data-dock-seam="">
          <RailEdgeControl
            expanded
            side="start"
            chevron="right"
            onToggle={onClose}
            label={t("chat.closeSidePanel", "收起侧栏")}
            hint={t("chat.closeSidePanel", "收起侧栏")}
            onResizeStart={(e) => onResizeStart(e, "horizontal")}
            resizeLabel={t("chat.resizeDockWidth", "调整右侧面板宽度")}
            resizeGripProps={rightResizeHandleProps}
          />
        </div>
      )}

      {panel}
    </>
  );
}
