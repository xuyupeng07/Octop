import { useEffect, useRef } from "react";
import { usePageActive } from "../context/PageActiveContext";

/**
 * Run a soft refresh when a keep-alive page becomes visible again.
 *
 * The page stays mounted (state, scroll and selection survive), but data may
 * have changed elsewhere. Callers should pass a silent/soft refresh so the
 * user sees the old content until the new response lands.
 */
export function usePageActivation(callback: () => void): void {
  const active = usePageActive();
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!active) return;
    if (!mountedRef.current) {
      // First visible mount is handled by the page's normal initial load.
      mountedRef.current = true;
      return;
    }
    callbackRef.current();
  }, [active]);
}
