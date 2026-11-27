import { useCallback, useState } from "react";
import { useIsMobile } from "./useIsMobile";

export type CardTableViewMode = "card" | "table";

function readStoredMode(
  storageKey: string | undefined,
): CardTableViewMode | null {
  if (!storageKey) return null;
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === "card" || stored === "table" ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Shared card/table view toggle.
 * The selected mode is honoured on all viewports (including mobile);
 * tables rely on existing horizontal-scroll CSS in layout.css.
 *
 * Pass ``storageKey`` to remember the choice across reloads — the same
 * pattern as nav width / panel collapse.
 */
export function useCardTableView(
  defaultMode: CardTableViewMode = "table",
  storageKey?: string,
) {
  const isMobile = useIsMobile();
  const [viewMode, setViewModeState] = useState<CardTableViewMode>(
    () => readStoredMode(storageKey) ?? defaultMode,
  );

  const setViewMode = useCallback(
    (
      next:
        | CardTableViewMode
        | ((previous: CardTableViewMode) => CardTableViewMode),
    ) => {
      setViewModeState((previous) => {
        const value = typeof next === "function" ? next(previous) : next;
        if (storageKey) {
          try {
            localStorage.setItem(storageKey, value);
          } catch {
            /* ignore */
          }
        }
        return value;
      });
    },
    [storageKey],
  );

  const showCardView = viewMode === "card";
  return { isMobile, viewMode, setViewMode, showCardView };
}
