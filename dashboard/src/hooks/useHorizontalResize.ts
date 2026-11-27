import { useCallback } from "react";
import { useResizablePanel } from "./useResizablePanel";

interface UseHorizontalResizeOptions {
  min: number;
  max: number;
  defaultSize: number;
  storageKey?: string;
}

/**
 * Drag-to-resize a left panel width (pixels).
 *
 * Compatibility wrapper over {@link useResizablePanel} for page list panels
 * that hang the handle next to the pane instead of owning a ref. The target is
 * resolved from the handle at drag start; live widths are written to that
 * element and React state commits on pointerup.
 */
export function useHorizontalResize({
  min,
  max,
  defaultSize,
  storageKey,
}: UseHorizontalResizeOptions) {
  const { size, isResizing, startResize, handleProps } = useResizablePanel({
    min,
    max,
    defaultSize,
    storageKey,
  });

  const onResizeStart = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const handle = e.currentTarget as HTMLElement;

      // Prefer previous sibling (tree pane); fall back to parent of divider.
      const prev = handle.previousElementSibling;
      const parent = handle.parentElement;
      const treeCandidate =
        prev instanceof HTMLElement
          ? prev
          : parent?.previousElementSibling instanceof HTMLElement
          ? parent.previousElementSibling
          : null;
      // WorkspaceDrawer: resizeHandle is inside splitDivider; tree is
      // splitDivider.previousElementSibling.
      const divider =
        handle.closest("[data-split-divider]") ?? handle.parentElement;
      const fromDivider =
        divider?.previousElementSibling instanceof HTMLElement
          ? divider.previousElementSibling
          : null;

      startResize(e, { targetEl: fromDivider ?? treeCandidate });
    },
    [startResize],
  );

  return { size, isResizing, onResizeStart, handleProps };
}
