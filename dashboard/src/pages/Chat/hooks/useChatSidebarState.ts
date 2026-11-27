import { useCallback, useRef, useSyncExternalStore } from "react";
import { useResizablePanel } from "../../../hooks/useResizablePanel";

export const CHAT_SIDEBAR_KEY = "octop:chat-sidebar:open";
export const CHAT_SIDEBAR_WIDTH_KEY = "octop:chat-sidebar:width";
export const SIDEBAR_WIDTH_MIN = 200;
export const SIDEBAR_WIDTH_MAX = 360;
export const SIDEBAR_WIDTH_DEFAULT = 248;
/** Viewport width at/above which the chat history rail defaults open. */
export const CHAT_SIDEBAR_WIDE_BREAKPOINT = 1200;

/**
 * Resolve initial open state: explicit localStorage preference wins;
 * otherwise default open on wide viewports only. Does not react to resize.
 */
export function resolveChatSidebarDefaultOpen(
  stored: string | null,
  viewportWidth: number,
): boolean {
  if (stored === "true") return true;
  if (stored === "false") return false;
  return viewportWidth >= CHAT_SIDEBAR_WIDE_BREAKPOINT;
}

let sidebarOpen = (() => {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(CHAT_SIDEBAR_KEY);
  } catch {
    stored = null;
  }
  const width =
    typeof window !== "undefined" && typeof window.innerWidth === "number"
      ? window.innerWidth
      : 0;
  return resolveChatSidebarDefaultOpen(stored, width);
})();

const sidebarListeners = new Set<() => void>();

function setSidebarOpenGlobal(value: boolean | ((prev: boolean) => boolean)) {
  const next = typeof value === "function" ? value(sidebarOpen) : value;
  if (next === sidebarOpen) return;
  sidebarOpen = next;
  try {
    localStorage.setItem(CHAT_SIDEBAR_KEY, String(next));
  } catch {
    /* ignore */
  }
  for (const fn of sidebarListeners) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

function subscribeSidebar(listener: () => void) {
  sidebarListeners.add(listener);
  return () => {
    sidebarListeners.delete(listener);
  };
}

function getSidebarSnapshot() {
  return sidebarOpen;
}

export function useChatSidebarOpen(): [
  boolean,
  (v: boolean | ((prev: boolean) => boolean)) => void,
] {
  const value = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    getSidebarSnapshot,
  );
  return [value, setSidebarOpenGlobal];
}

/**
 * Sidebar open/width state with the shared drag-to-resize controller.
 *
 * Width is written straight to the rail DOM during a drag (rAF-batched by the
 * controller) so React does not re-render SessionList on every pointermove;
 * React state + localStorage commit only on pointerup.
 */
export function useChatSidebarState(isMobile: boolean) {
  const [sidebarOpen, setSidebarOpen] = useChatSidebarOpen();
  const sidebarElRef = useRef<HTMLDivElement | null>(null);
  const {
    size: sidebarWidth,
    isResizing: isSidebarResizing,
    startResize,
    handleProps,
  } = useResizablePanel({
    min: SIDEBAR_WIDTH_MIN,
    max: SIDEBAR_WIDTH_MAX,
    defaultSize: SIDEBAR_WIDTH_DEFAULT,
    storageKey: CHAT_SIDEBAR_WIDTH_KEY,
    targetRef: sidebarElRef,
    applySize: (element, width) => {
      element.style.width = `${width}px`;
      element.style.minWidth = `${width}px`;
    },
  });

  const handleSidebarResizeStart = useCallback(
    (e: React.PointerEvent) => {
      if (isMobile) return;
      startResize(e);
    },
    [isMobile, startResize],
  );

  return {
    sidebarOpen,
    setSidebarOpen,
    sidebarWidth,
    isSidebarResizing,
    sidebarElRef,
    handleSidebarResizeStart,
    sidebarResizeHandleProps: handleProps,
  };
}
