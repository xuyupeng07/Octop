import { useCallback, useMemo, useRef } from "react";
import { useResizablePanel } from "../../../hooks/useResizablePanel";

export type PanelSizes = { rightWidth: number; bottomHeight: number };
export type PanelResizeDirection = "horizontal" | "vertical";

const MIN_SIZE = 280;

/**
 * Resolve the element that owns the docked panel's width/height.
 *
 * The handle sits inside a seam wrapper (right rail) or is a direct sibling of
 * the keep-alive host (bottom rail). The host uses ``display: contents`` while
 * open — inline width/height on it are inert, so the size must be written to
 * the inner ``[data-dock-panel]`` element.
 */
function resolvePanelElement(handle: HTMLElement): HTMLElement | null {
  const seam = handle.closest("[data-dock-seam]");
  const sibling =
    (seam instanceof HTMLElement ? seam.nextElementSibling : null) ??
    handle.nextElementSibling;
  if (!(sibling instanceof HTMLElement)) return null;
  if (sibling.hasAttribute("data-dock-panel")) return sibling;
  return sibling.querySelector<HTMLElement>("[data-dock-panel]");
}

/**
 * Shared docked-panel resize (right width / bottom height).
 *
 * Two one-axis controllers from {@link useResizablePanel}; live drags write to
 * the dock element, commits update the persisted size object. The returned
 * handle props add keyboard support and ARIA separator semantics.
 */
export function usePanelResize(
  initialSizes: PanelSizes,
  onPersist: (sizes: PanelSizes) => void,
) {
  const initialRef = useRef(initialSizes);
  const onPersistRef = useRef(onPersist);
  onPersistRef.current = onPersist;
  const sizesRef = useRef<PanelSizes>(initialSizes);

  const width = useResizablePanel({
    axis: "x",
    min: MIN_SIZE,
    max: () => window.innerWidth * 0.7,
    defaultSize: initialRef.current.rightWidth,
    invert: true,
    onCommit: (rightWidth) => {
      const next = { ...sizesRef.current, rightWidth };
      sizesRef.current = next;
      onPersistRef.current(next);
    },
  });
  const height = useResizablePanel({
    axis: "y",
    min: MIN_SIZE,
    max: () => window.innerHeight * 0.75,
    defaultSize: initialRef.current.bottomHeight,
    invert: true,
    onCommit: (bottomHeight) => {
      const next = { ...sizesRef.current, bottomHeight };
      sizesRef.current = next;
      onPersistRef.current(next);
    },
  });
  const panelSizes = useMemo(
    () => ({ rightWidth: width.size, bottomHeight: height.size }),
    [height.size, width.size],
  );
  sizesRef.current = panelSizes;

  const { startResize: startWidthResize, setSize: setWidthSize } = width;
  const { startResize: startHeightResize, setSize: setHeightSize } = height;

  const handleResizeStart = useCallback(
    (e: React.PointerEvent, direction: PanelResizeDirection) => {
      const panelEl = resolvePanelElement(e.currentTarget as HTMLElement);
      if (direction === "horizontal") {
        startWidthResize(e, { targetEl: panelEl });
      } else {
        startHeightResize(e, { targetEl: panelEl });
      }
    },
    [startHeightResize, startWidthResize],
  );

  /** Legacy API for callers that set both sizes at once. */
  const setPanelSizes = useCallback(
    (next: PanelSizes) => {
      sizesRef.current = next;
      setWidthSize(next.rightWidth);
      setHeightSize(next.bottomHeight);
    },
    [setHeightSize, setWidthSize],
  );

  return {
    panelSizes,
    setPanelSizes,
    isResizing: width.isResizing || height.isResizing,
    handleResizeStart,
    rightHandleProps: width.handleProps,
    bottomHandleProps: height.handleProps,
  };
}
