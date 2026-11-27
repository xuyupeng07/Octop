import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import cx from "classnames";

import styles from "./SmoothCollapse.module.less";

export interface SmoothCollapseProps {
  open: boolean;
  children: ReactNode;
  /** Extra class on the animated grid wrapper. */
  className?: string;
  /** Extra class on the inner body (the element that actually holds content). */
  innerClassName?: string;
  /** Duration of the height transition in milliseconds. Defaults to 260. */
  duration?: number;
  /**
   * Drop the body from the DOM after the collapse finishes. Use this for
   * read-only, potentially heavy content (tool output, process folds) so
   * closed folds do not keep images / markdown / editors mounted.
   *
   * Leave it off for stateful bodies (forms, scroll containers, trees) that
   * must survive a collapse.
   */
  unmountOnClose?: boolean;
}

/**
 * Auto-height disclosure animation shared by every custom expand/collapse
 * surface in the dashboard.
 *
 * Why the grid trick instead of measuring / max-height:
 * - `grid-template-rows: 0fr → 1fr` animates to the content's natural height,
 *   so streaming text, async images and late layout all stay in sync without
 *   a ResizeObserver or hard-coded max-height guesses.
 * - Content stays mounted by default, so scroll position, form fields and
 *   expanded tree children are not reset by a collapse.
 * - The browser interpolates the row size smoothly; no JS animation loop.
 *
 * Closed bodies are `aria-hidden` + `inert`, so they leave both the
 * accessibility tree and the tab order even though they stay in the DOM.
 */
export default function SmoothCollapse({
  open,
  children,
  className,
  innerClassName,
  duration = 260,
  unmountOnClose = false,
}: SmoothCollapseProps) {
  // Stateful folds mount their content up front so forms / scroll positions
  // survive a collapse. Heavy read-only folds opt into lazy mount via
  // ``unmountOnClose`` and only exist while open (plus the exit transition).
  const [mounted, setMounted] = useState(open || !unmountOnClose);
  // `shown` trails `open` by one frame when opening so the browser has a
  // 0fr starting style to interpolate from.
  const [shown, setShown] = useState(open);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    if (!open) {
      setShown(false);
      return;
    }
    const frame = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(frame);
  }, [open, mounted]);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    if (open) element.removeAttribute("inert");
    else element.setAttribute("inert", "");
  }, [open, mounted]);

  useEffect(() => {
    if (open || !mounted || !unmountOnClose) return;
    // Keep the body until the collapse transition has finished, then drop it.
    const timer = window.setTimeout(() => setMounted(false), duration + 40);
    return () => window.clearTimeout(timer);
  }, [duration, mounted, open, unmountOnClose]);

  if (!mounted) return null;

  return (
    <div
      ref={rootRef}
      className={cx(styles.root, shown && styles.open, className)}
      style={
        {
          "--smooth-collapse-duration": `${duration}ms`,
          "--smooth-collapse-fade-duration": `${Math.round(duration * 0.72)}ms`,
        } as CSSProperties
      }
      data-open={open ? "true" : "false"}
      aria-hidden={!open || undefined}
    >
      <div className={styles.clip}>
        <div className={cx(styles.body, innerClassName)}>{children}</div>
      </div>
    </div>
  );
}
